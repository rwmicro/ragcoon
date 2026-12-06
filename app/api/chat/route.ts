import { SYSTEM_PROMPT_DEFAULT } from "@/lib/config"
import { getAllModels } from "@/lib/models"
import { getMCPTools } from "@/lib/mcp/client"
import { getRagApiUrl } from "@/lib/server-config"
import { pageReaderTools, webSearchTools } from "@/lib/tools/web-search"
import { localTools, TOOL_APPROVAL_SECRET } from "@/lib/tools/local"
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  extractReasoningMiddleware,
  stepCountIs,
  streamText,
  toUIMessageStream,
  wrapLanguageModel,
  type ToolSet,
  type UIMessage,
} from "ai"
import {
  logUserMessage,
  storeAssistantMessage,
  validateAndTrackUsage,
} from "./api"
import { createErrorResponse, extractErrorMessage } from "./utils"
import { logger } from "@/lib/logger"
import { requireLocalRequest } from "@/lib/local-only"
import { buildRagQueryPayload, type RagSettingsInput } from "@/lib/rag-settings-store/payload"
import { uiMessageText, uiMessageToMessage } from "@/lib/ai-message-adapter"
import type { Attachment } from "@/lib/file-handling"

export const maxDuration = 60

type ChatRequest = {
  messages: UIMessage[]
  chatId: string
  userId: string
  model: string
  isAuthenticated: boolean
  systemPrompt: string
  enableSearch: boolean
  /** Native local tools (read/edit files, shell). Off by default. */
  enableLocalTools?: boolean
  message_group_id?: string
  /** Attachments of the message being sent, kept out of the SDK message parts. */
  attachments?: Attachment[]
  /** When set, the request goes through the RAG backend even for non-`rag:` models. */
  ragCollectionId?: string | null
  /** Persisted RAG dashboard settings, used to build the backend query payload. */
  ragSettings?: RagSettingsInput
  // AI Settings (optional)
  aiSettings?: {
    // LLM generation
    temperature?: number
    maxTokens?: number
    topP?: number
    frequencyPenalty?: number
    presencePenalty?: number
    enableWebSearch?: boolean
    // RAG retrieval
    enableGraphRAG?: boolean
    graphExpansionDepth?: number
    graphAlpha?: number
    enableHyDE?: boolean
    hydeFusion?: "average" | "max" | "rrf"
    numHypotheticalDocs?: number
    enableMultiQuery?: boolean
    numQueryVariations?: number
    // Advanced retrieval
    enableMultiHop?: boolean
    maxHops?: number
    enableContrastive?: boolean
    enableMMR?: boolean
    mmrLambda?: number
    enableAdaptiveAlpha?: boolean
    // Multilingual
    enableMultilingual?: boolean
    queryLanguage?: string | null
    useMultilingualEmbeddings?: boolean
    useMultilingualBM25?: boolean
    useMultilingualHyDE?: boolean
    useMultilingualClassifier?: boolean
    detectLanguage?: boolean
    // LLM override (per-request)
    llmModelOverride?: string
    llmProvider?: string
    llmBaseUrlOverride?: string
    llmTimeout?: number
  }
}

export async function POST(req: Request) {
  const denied = requireLocalRequest(req)
  if (denied) return denied

  // Rate limiting (disabled for local-only usage)
  // Enable by setting ENABLE_RATE_LIMITING=true in .env
  if (process.env.ENABLE_RATE_LIMITING === 'true') {
    const { rateLimiter, RATE_LIMITS, getClientIdentifier, createRateLimitResponse } = await import('@/lib/rate-limiter')
    const clientId = getClientIdentifier(req)
    const rateLimit = rateLimiter.check(clientId, RATE_LIMITS.CHAT.maxRequests, RATE_LIMITS.CHAT.windowMs)

    if (!rateLimit.allowed) {
      logger.warn({ clientId }, "rate limit exceeded")
      return createRateLimitResponse(rateLimit.resetTime)
    }
  }

  try {
    const {
      messages: uiMessages,
      chatId,
      userId,
      model,
      isAuthenticated,
      systemPrompt,
      enableSearch,
      enableLocalTools,
      message_group_id,
      attachments,
      ragCollectionId,
      ragSettings,
      aiSettings,
    } = (await req.json()) as ChatRequest

    if (!Array.isArray(uiMessages) || uiMessages.length === 0 || !chatId || !userId) {
      return new Response(
        JSON.stringify({ error: "Error, missing information" }),
        { status: 400 }
      )
    }

    const validation = await validateAndTrackUsage({
      userId,
      model,
      isAuthenticated,
    })

    const userMessage = uiMessages[uiMessages.length - 1]
    const contentStr = uiMessageText(userMessage)

    const [allModels] = await Promise.all([
      getAllModels(),
      userMessage?.role === 'user' ? logUserMessage({
        validation,
        userId,
        chatId,
        id: userMessage.id,
        content: contentStr,
        attachments,
        model,
        isAuthenticated,
        message_group_id,
      }) : Promise.resolve(),
    ])

    const modelConfig = allModels.find((m) => m.id === model)

    if (!modelConfig) {
      logger.error({ model }, "model not found in available models")
      throw new Error(`Model ${model} not found`)
    }

    const RAG_API_URL = getRagApiUrl()

    // RAG handling — proxy to the Python backend. A selected collection uses
    // this same branch even when the model is a regular Ollama/LM Studio one.
    const isRagRequest =
      modelConfig.isRAG || model.startsWith('rag:') || Boolean(ragCollectionId)

    if (isRagRequest) {
      const query = contentStr.trim().slice(0, 10_000)
      if (!query) {
        return new Response(
          JSON.stringify({ error: 'Empty query' }),
          { status: 400 }
        )
      }

      // Extract conversation history (excluding the current user message)
      const conversationHistory = uiMessages.slice(0, -1).map(msg => ({
        role: msg.role,
        content: uiMessageText(msg),
      }))

      // Bound the backend call, but let a deliberately slow local model
      // run: the old hardcoded 60 s cut off valid answers. `llmTimeout`
      // from the settings wins when set.
      const ragTimeoutMs = Math.min(
        Math.max(
          aiSettings?.llmTimeout ??
            Number(process.env.RAG_QUERY_TIMEOUT_MS ?? 120_000),
          5_000
        ),
        600_000
      )

      const stream = createUIMessageStream({
        originalMessages: uiMessages,
        onError: (error) => {
          logger.error({ err: error }, "[RAG] error in stream")
          return error instanceof Error ? error.message : String(error)
        },
        execute: async ({ writer }) => {
          let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
          const ragAbort = new AbortController()
          const ragTimeout = setTimeout(() => ragAbort.abort(), ragTimeoutMs)
          const textId = 'rag-answer'

          try {
            // Prefer the collection selected in the chat input; otherwise fall
            // back to the collection encoded in a `rag:<collection>` model, and
            // finally to the first available collection.
            let collectionId: string | null =
              (ragCollectionId && ragCollectionId.trim()) || null

            if (!collectionId && model.startsWith('rag:')) {
              collectionId = model.slice(model.indexOf(':') + 1) || null
            }

            if (!collectionId) {
              // Fetch available collections and use the first one
              try {
                const collectionsResponse = await fetch(`${RAG_API_URL}/collections`, {
                  signal: ragAbort.signal,
                })
                if (collectionsResponse.ok) {
                  const collectionsData = await collectionsResponse.json()
                  if (collectionsData?.collections?.length > 0) {
                    collectionId = collectionsData.collections[0].id
                  }
                }
              } catch (error) {
                logger.warn({ err: error }, "[RAG] could not fetch collections")
              }
            }

            // Single, shared payload builder: dashboard settings are honoured
            // instead of the hardcoded top_k/rerank values this route used to
            // send.
            const payload = buildRagQueryPayload({
              ragSettings,
              aiSettings,
              query,
              collectionId,
              conversationHistory,
              systemPrompt,
              stream: true,
            })

            // Call Python backend streaming API
            const pythonResponse = await fetch(`${RAG_API_URL}/query/stream`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: ragAbort.signal,
              body: JSON.stringify(payload),
            })

            if (!pythonResponse.ok) {
              throw new Error(`Python backend error: ${pythonResponse.statusText}`)
            }

            reader = pythonResponse.body?.getReader()
            if (!reader) {
              throw new Error('No response body from Python backend')
            }

            const decoder = new TextDecoder()
            let buffer = ""
            let fullAnswer = ''
            // Opaque to this route: read only for length and re-serialized as-is.
            let ragSources: unknown[] = []
            // The "no relevant documents" outcome arrives as a status event with
            // status:"error", normally followed by a plain text tail. Keep the
            // message as a fallback answer.
            let statusErrorMessage: string | null = null
            let textStarted = false

            const emitText = (chunk: string) => {
              if (!chunk) return
              if (!textStarted) {
                writer.write({ type: 'text-start', id: textId })
                textStarted = true
              }
              fullAnswer += chunk
              writer.write({ type: 'text-delta', id: textId, delta: chunk })
            }

            const processLine = (line: string) => {
              if (!line.trim()) return

              if (line.startsWith("data: ")) {
                const data = line.slice(6).trim()
                if (!data || data === "[DONE]") return

                try {
                  const json = JSON.parse(data)

                  if (json.type === "sources") {
                    ragSources = json.sources || []
                    return
                  }

                  if (json.type === "status") {
                    if (json.status === "error" && json.message) {
                      statusErrorMessage = json.message
                    }
                    return
                  }

                  if (json.token) {
                    emitText(json.token)
                  } else if (json.content) {
                    emitText(json.content)
                  }
                } catch {
                  // Not JSON — treat as raw text
                  if (data.trim()) {
                    emitText(data)
                  }
                }
              } else if (line.trim()) {
                emitText(line)
              }
            }

            while (true) {
              const { done, value } = await reader.read()
              if (done) break

              buffer += decoder.decode(value, { stream: true })

              const lines = buffer.split("\n")
              buffer = lines.pop() || ""

              for (const line of lines) {
                processLine(line)
              }
            }

            // The stream's last line often lacks a trailing newline — the
            // backend's plain-text tail does — and would otherwise die in the
            // buffer, storing an empty answer.
            processLine(buffer)

            // Nothing streamed: surface the outcome message instead of
            // storing and showing an empty assistant reply.
            if (!fullAnswer.trim() && statusErrorMessage) {
              emitText(statusErrorMessage)
            }

            if (textStarted) {
              writer.write({ type: 'text-end', id: textId })
            }

            if (ragSources.length > 0) {
              writer.write({
                type: 'data-rag_sources',
                id: 'rag-sources',
                data: { sources: ragSources },
              })
            }

            // Persist the sources alongside the answer so they stay visible
            // after a reload.
            const sourcesAttachments =
              ragSources.length > 0
                ? [
                    {
                      name: '__rag_sources__',
                      contentType: 'application/json',
                      url: `data:application/json;base64,${Buffer.from(
                        JSON.stringify(ragSources)
                      ).toString('base64')}`,
                    },
                  ]
                : undefined

            await storeAssistantMessage({
              validation,
              chatId,
              messages: [{
                id: crypto.randomUUID(),
                role: 'assistant',
                content: fullAnswer,
                ...(sourcesAttachments ? { experimental_attachments: sourcesAttachments } : {}),
              }],
              message_group_id,
              model,
            })
          } finally {
            clearTimeout(ragTimeout)
            await reader?.cancel().catch(() => {})
          }
        },
      })

      return createUIMessageStreamResponse({ stream })
    }

    // Regular (non-RAG) model handling
    if (!modelConfig.apiSdk) {
      logger.error({ model }, "model has no apiSdk configured")
      throw new Error(`Model ${model} configuration error`)
    }

    // Only enable web search when the toggle is on AND the API key is configured
    const shouldEnableWebSearch =
      (enableSearch || aiSettings?.enableWebSearch || false) &&
      !!process.env.TAVILY_API_KEY

    let effectiveSystemPrompt = systemPrompt || SYSTEM_PROMPT_DEFAULT

    // Enhance system prompt when web search is enabled
    if (shouldEnableWebSearch) {
      const now = new Date()
      const currentDate = now.toLocaleDateString("en-US", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      })

      effectiveSystemPrompt = `Today's date is ${currentDate}.

${effectiveSystemPrompt}

You have access to a web search tool. Use it when the question requires up-to-date information, recent events, or when you are not confident in your answer. You do not need to search for every question — use your judgment.

When you do use web search:
1. Use a clear, specific query
2. Analyze the results carefully
3. Synthesize information from multiple sources when possible
4. Cite sources by mentioning the website names or URLs`
    }

    // Ollama doesn't require API keys
    const apiKey: string | undefined = undefined

    // Native local tools (file access + shell). The shell/edit tools pause the
    // stream and ask the UI for an explicit approval before running.
    const shouldEnableLocalTools = enableLocalTools === true

    if (shouldEnableLocalTools) {
      effectiveSystemPrompt = `You have local tools scoped to the project folder:
- read_file: read a file (or list a directory).
- edit_file: replace an exact string in a file, or create a file with an empty old_string. Read before editing.
- shell: run a shell command in the project folder.

File edits and shell commands require the user's approval; the UI will show an Allow/Deny card and pause until they answer. Keep commands non-interactive. Never assume a command succeeded: check its exit code and stderr.

${effectiveSystemPrompt}`
    }

    // Build tools object
    const mcpTools = await getMCPTools()
    const tools: ToolSet = {
      ...(shouldEnableWebSearch ? { ...webSearchTools, ...pageReaderTools } : {}),
      ...mcpTools,
      ...(shouldEnableLocalTools ? localTools : {}),
    }

    const hasTools = Object.keys(tools).length > 0
    // Approvals are signed when a secret is configured, so a replayed approval
    // cannot be forged by another page on the machine.
    const toolApprovalOptions = shouldEnableLocalTools
      ? {
          toolApproval: {
            edit_file: "user-approval" as const,
            shell: "user-approval" as const,
          },
          ...(TOOL_APPROVAL_SECRET
            ? { experimental_toolApprovalSecret: TOOL_APPROVAL_SECRET }
            : {}),
        }
      : {}
    const sdkModel = wrapLanguageModel({
      model: modelConfig.apiSdk(apiKey, { enableSearch: shouldEnableWebSearch }),
      middleware: extractReasoningMiddleware({ tagName: 'think' }),
    })
    // Ignore tool calls whose result never arrived (aborted or failed step):
    // they would otherwise throw while converting an older turn. Passing the
    // tool set keeps real outputs when the history is replayed on a later turn.
    const modelMessages = await convertToModelMessages(uiMessages, {
      tools,
      ignoreIncompleteToolCalls: true,
    })
    const result = streamText({
      model: sdkModel,
      system: effectiveSystemPrompt,
      messages: modelMessages,
      ...(hasTools ? { tools, stopWhen: stepCountIs(10) } : {}),
      ...toolApprovalOptions,
      // Apply AI settings
      temperature: aiSettings?.temperature,
      maxOutputTokens: aiSettings?.maxTokens,
      topP: aiSettings?.topP,
      frequencyPenalty: aiSettings?.frequencyPenalty,
      presencePenalty: aiSettings?.presencePenalty,
      onError: ({ error }) => {
        logger.error({ err: error }, "streaming error occurred")
        // Let the UI stream surface the error to the client.
      },
    })

    const uiStream = toUIMessageStream({
      stream: result.stream,
      sendReasoning: true,
      sendSources: true,
      originalMessages: uiMessages,
      onError: (error: unknown) => {
        logger.error({ err: error }, "error forwarded to client")
        return extractErrorMessage(error)
      },
      onEnd: async ({ responseMessage }) => {
        const stored = uiMessageToMessage(responseMessage)
        // Tool-only turns happen when the stream pauses for a user approval.
        // Persisting them would leave a blank assistant bubble in the history
        // after a reload (tool parts are not read back from SQLite).
        const isToolOnlyTurn =
          !stored.content.trim() &&
          (stored.parts?.some((part) => part.type === "tool-invocation") ??
            false)
        if (isToolOnlyTurn) return

        await storeAssistantMessage({
          validation,
          chatId,
          messages: [stored],
          message_group_id,
          model,
        })
      },
    })

    return createUIMessageStreamResponse({ stream: uiStream })
  } catch (err: unknown) {
    logger.error({ err }, "error in /api/chat")
    const error = err as {
      code?: string
      message?: string
      statusCode?: number
    }

    return createErrorResponse(error)
  }
}
