import { SYSTEM_PROMPT_DEFAULT } from "@/lib/config"
import { getAllModels } from "@/lib/models"
import { getMCPTools } from "@/lib/mcp/client"
import { getRagApiUrl } from "@/lib/server-config"
import { pageReaderTools, webSearchTools } from "@/lib/tools/web-search"
import { Attachment } from "@ai-sdk/ui-utils"
import { extractReasoningMiddleware, Message as MessageAISDK, streamText, ToolSet, wrapLanguageModel } from "ai"
import {
  logUserMessage,
  storeAssistantMessage,
  validateAndTrackUsage,
} from "./api"
import { createErrorResponse, extractErrorMessage } from "./utils"
import { logger } from "@/lib/logger"
import { extractMessageText, type MessageContent, type MessageContentPart } from "@/lib/message-content"

export const maxDuration = 60

type ChatRequest = {
  messages: MessageAISDK[]
  chatId: string
  userId: string
  model: string
  isAuthenticated: boolean
  systemPrompt: string
  enableSearch: boolean
  message_group_id?: string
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
      messages: rawMessages,
      chatId,
      userId,
      model,
      isAuthenticated,
      systemPrompt,
      enableSearch,
      message_group_id,
      aiSettings,
    } = (await req.json()) as ChatRequest

    if (!rawMessages || !chatId || !userId) {
      return new Response(
        JSON.stringify({ error: "Error, missing information" }),
        { status: 400 }
      )
    }

    // Clean all messages upfront to remove any tool_result parts that might cause issues
    // This is critical because the AI SDK validation is very strict
    const messages = rawMessages.map(msg => {
      if (typeof msg.content === 'string') {
        return msg
      }

      if (Array.isArray(msg.content)) {
        const cleanedParts = (msg.content as MessageContentPart[]).filter((part) => {
          // Completely remove tool_result parts - they often cause validation errors
          if (part.type === 'tool_result') {
            return false
          }
          return true
        })

        // If no parts remain, convert to empty string
        if (cleanedParts.length === 0) {
          return {
            ...msg,
            content: ''
          }
        }

        return {
          ...msg,
          content: cleanedParts
        }
      }

      return msg
    })

    const validation = await validateAndTrackUsage({
      userId,
      model,
      isAuthenticated,
    })

    const userMessage = messages[messages.length - 1]
    const contentStr = extractMessageText(userMessage.content as MessageContent)

    const [allModels] = await Promise.all([
      getAllModels(),
      userMessage?.role === 'user' ? logUserMessage({
        validation,
        userId,
        chatId,
        content: contentStr,
        attachments: userMessage.experimental_attachments as Attachment[],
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

    // RAG model handling - proxy to Python backend
    if (modelConfig.isRAG || model.startsWith('rag:')) {

      const rawQuery = extractMessageText(userMessage.content as MessageContent)

      const query = rawQuery.trim().slice(0, 10_000)
      if (!query) {
        return new Response(
          JSON.stringify({ error: 'Empty query' }),
          { status: 400 }
        )
      }

      // Extract conversation history (excluding the current user message)
      const conversationHistory = messages.slice(0, -1).map(msg => ({
        role: msg.role,
        content: extractMessageText(msg.content as MessageContent),
      }))

      // Create streaming response from Python backend
      const encoder = new TextEncoder()
      let fullAnswer = ''
      // Opaque to this route: read only for length and re-serialized as-is.
      let ragSources: unknown[] = []

      const stream = new ReadableStream({
        async start(controller) {
          let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
          // Abort the Python fetch after 60 s (matches Next.js maxDuration)
          const ragAbort = new AbortController()
          const ragTimeout = setTimeout(() => ragAbort.abort(), 60_000)

          try {
            // Determine collection_id from model name or use default
            let collectionId: string | null = null
            if (model.startsWith('rag:')) {
              collectionId = model.split(':')[1]
            } else {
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

            // Call Python backend streaming API
            const pythonResponse = await fetch(`${RAG_API_URL}/query/stream`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: ragAbort.signal,
              body: JSON.stringify({
                query,
                conversation_history: conversationHistory,
                collection_id: collectionId,
                top_k: 10,
                use_hybrid_search: true,
                // Multi-query
                use_multi_query: aiSettings?.enableMultiQuery ?? false,
                num_query_variations: aiSettings?.numQueryVariations ?? 2,
                // Retrieval
                use_reranking: true,
                use_compression: false,
                // Graph RAG
                use_graph_rag: aiSettings?.enableGraphRAG ?? false,
                graph_expansion_depth: aiSettings?.graphExpansionDepth ?? 1,
                graph_alpha: aiSettings?.graphAlpha ?? 0.7,
                // HyDE
                use_hyde: aiSettings?.enableHyDE ?? false,
                hyde_fusion: aiSettings?.hydeFusion ?? "rrf",
                num_hypothetical_docs: aiSettings?.numHypotheticalDocs ?? 3,
                use_adaptive_fusion: aiSettings?.enableAdaptiveAlpha ?? false,
                // Advanced retrieval
                enable_multi_hop: aiSettings?.enableMultiHop ?? false,
                max_hops: aiSettings?.maxHops ?? 2,
                enable_contrastive: aiSettings?.enableContrastive ?? false,
                enable_mmr: aiSettings?.enableMMR ?? false,
                mmr_lambda: aiSettings?.mmrLambda ?? 0.5,
                // Multilingual
                enable_multilingual: aiSettings?.enableMultilingual ?? false,
                query_language: aiSettings?.queryLanguage ?? null,
                use_multilingual_embeddings: aiSettings?.useMultilingualEmbeddings ?? false,
                use_multilingual_bm25: aiSettings?.useMultilingualBM25 ?? false,
                use_multilingual_hyde: aiSettings?.useMultilingualHyDE ?? false,
                use_multilingual_classifier: aiSettings?.useMultilingualClassifier ?? false,
                detect_language: aiSettings?.detectLanguage ?? false,
                // LLM override
                ...(aiSettings?.llmModelOverride && { llm_model_override: aiSettings.llmModelOverride }),
                ...(aiSettings?.llmProvider && { llm_provider: aiSettings.llmProvider }),
                ...(aiSettings?.llmBaseUrlOverride && { llm_base_url_override: aiSettings.llmBaseUrlOverride }),
                ...(aiSettings?.llmTimeout && { llm_timeout: aiSettings.llmTimeout }),
                // Generation
                system_prompt: systemPrompt,
                stream: true,
              }),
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
            // See lib/api.ts: the "no relevant documents" outcome arrives as a
            // status event with status:"error", normally followed by a plain
            // text tail. Keep the message as a fallback answer.
            let statusErrorMessage: string | null = null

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
                      fullAnswer += json.token
                      controller.enqueue(encoder.encode(`0:${JSON.stringify(json.token)}\n`))
                    } else if (json.content) {
                      fullAnswer += json.content
                      controller.enqueue(encoder.encode(`0:${JSON.stringify(json.content)}\n`))
                    }
                  } catch {
                    // Not JSON — treat as raw text
                    if (data.trim()) {
                      fullAnswer += data
                      controller.enqueue(encoder.encode(`0:${JSON.stringify(data)}\n`))
                    }
                  }
                } else if (line.trim()) {
                  fullAnswer += line
                  controller.enqueue(encoder.encode(`0:${JSON.stringify(line)}\n`))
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
              fullAnswer = statusErrorMessage
              controller.enqueue(encoder.encode(`0:${JSON.stringify(statusErrorMessage)}\n`))
            }

            if (ragSources.length > 0) {
              const sourcesData = JSON.stringify([{ type: 'rag_sources', sources: ragSources }])
              controller.enqueue(encoder.encode(`2:${sourcesData}\n`))
            }

            // Store message BEFORE closing the controller so errors can still be forwarded
            await storeAssistantMessage({
              validation,
              chatId,
              messages: [{ role: 'assistant', content: fullAnswer }],
              message_group_id,
              model,
            })

            controller.enqueue(encoder.encode(`d:{"finishReason":"stop"}\n`))
            controller.close()
          } catch (error) {
            // Cancel the upstream reader so the Python backend stops streaming
            await reader?.cancel().catch(() => {})
            logger.error({ err: error }, "[RAG] error in stream")
            const errorMsg = error instanceof Error ? error.message : String(error)
            controller.enqueue(encoder.encode(`3:${JSON.stringify(errorMsg)}\n`))
            controller.close()
          } finally {
            clearTimeout(ragTimeout)
          }
        },
      })

      return new Response(stream, {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'X-Vercel-AI-Data-Stream': 'v1',
        },
      })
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

    // Messages are already cleaned at the top of the function
    const enhancedMessages = messages

    // Ollama doesn't require API keys
    const apiKey: string | undefined = undefined

    // Build tools object
    const mcpTools = await getMCPTools()
    const tools: ToolSet = {
      ...(shouldEnableWebSearch ? { ...webSearchTools, ...pageReaderTools } : {}),
      ...mcpTools,
    }

    const hasTools = Object.keys(tools).length > 0
    const sdkModel = wrapLanguageModel({
      model: modelConfig.apiSdk(apiKey, { enableSearch: shouldEnableWebSearch }),
      middleware: extractReasoningMiddleware({ tagName: 'think' }),
    })
    const result = streamText({
      model: sdkModel,
      system: effectiveSystemPrompt,
      messages: enhancedMessages as MessageAISDK[],
      ...(hasTools ? { tools, maxSteps: 10 } : {}),
      // Apply AI settings
      temperature: aiSettings?.temperature,
      maxTokens: aiSettings?.maxTokens,
      topP: aiSettings?.topP,
      frequencyPenalty: aiSettings?.frequencyPenalty,
      presencePenalty: aiSettings?.presencePenalty,
      onError: (err: unknown) => {
        logger.error({ err }, "streaming error occurred")
        // Don't set streamError anymore - let the AI SDK handle it through the stream
      },

      onFinish: async ({ response }) => {
        await storeAssistantMessage({
          validation,
          chatId,
          messages:
            response.messages as unknown as import("@/app/types/api.types").Message[],
          message_group_id,
          model,
        })
      },
    })

    return result.toDataStreamResponse({
      sendReasoning: true,
      sendSources: true,
      getErrorMessage: (error: unknown) => {
        logger.error({ err: error }, "error forwarded to client")
        return extractErrorMessage(error)
      },
    })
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
