import { useChatDraft } from "@/app/hooks/use-chat-draft"
import { toast } from "@/components/ui/toast"
import { getOrCreateGuestUserId } from "@/lib/api"
import { useChatSession } from "@/lib/chat-store/session/provider"
import { useAISettings } from "@/lib/ai-settings-store/provider"
import { MESSAGE_MAX_LENGTH, SYSTEM_PROMPT_DEFAULT } from "@/lib/config"
import { Attachment } from "@/lib/file-handling"
import { API_ROUTE_CHAT } from "@/lib/routes"
import type { UserProfile } from "@/lib/user/types"
import type { Message } from "@/app/types/message"
import { messageToUIMessage, uiMessageToMessage } from "@/lib/ai-message-adapter"
import {
  deleteMessagesByIds,
  updateMessageContent,
} from "@/lib/chat-store/messages/api"
import { useChat } from "@ai-sdk/react"
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  type UIMessage,
} from "ai"
import { useSearchParams } from "next/navigation"
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import { useRAG } from "@/hooks/useRAG"
import { normalizeChatErrorMessage, setBounded } from "./chat-core-utils"

type UseChatCoreProps = {
  initialMessages: Message[]
  isMessagesLoading: boolean
  draftValue: string
  refreshMessages: () => Promise<void>
  chatId: string | null
  user: UserProfile | null
  files: File[]
  setFiles: (files: File[]) => void
  ensureChatExists: (uid: string, input: string) => Promise<string | null>
  handleFileUploads: () => Promise<Attachment[] | null>
  selectedModel: string
  clearDraft: () => void
  bumpChat: (chatId: string) => void
  /** Keeps the messages provider in sync after a local delete/edit. */
  onMessagesMutated?: (messages: Message[]) => void
}

export function useChatCore({
  initialMessages,
  isMessagesLoading,
  draftValue,
  refreshMessages,
  chatId,
  user,
  files,
  setFiles,
  ensureChatExists,
  handleFileUploads,
  selectedModel,
  clearDraft,
  bumpChat,
  onMessagesMutated,
}: UseChatCoreProps) {
  // Get setChatId from session context
  const { setChatId } = useChatSession()

  // Get AI settings
  const { settings: aiSettings } = useAISettings()

  // Get RAG settings (raw store shape; the backend payload is built server-side)
  const { activeCollectionId, settings: ragSettings } = useRAG()

  // State management
  const [input, setInput] = useState(draftValue)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [enableSearch, setEnableSearchState] = useState(false)
  const [ragStatus, setRagStatus] = useState<"streaming" | "ready" | "submitted" | "error">("ready")

  // Persist enableSearch per chat in localStorage.
  // The read has to happen after mount (localStorage is not available during
  // SSR), so this is an intentional write-back rather than derived state.
  /* eslint-disable react-hooks/set-state-in-effect -- localStorage is a client-only external store */
  useEffect(() => {
    if (!chatId) return
    const stored = localStorage.getItem(`web-search:${chatId}`)
    setEnableSearchState(stored === 'true')
  }, [chatId])
  /* eslint-enable react-hooks/set-state-in-effect */

  const setEnableSearch = useCallback((val: boolean) => {
    setEnableSearchState(val)
    if (chatId) localStorage.setItem(`web-search:${chatId}`, String(val))
  }, [chatId])

  // Refs and derived state
  const hasSentFirstMessageRef = useRef(false)
  const prevChatIdRef = useRef<string | null>(chatId)
  const lastSubmitTimeRef = useRef<number>(0)
  const isSubmittingRef = useRef(false) // Prevent concurrent submissions

  // Stable ID for useChat. Deliberately constant for the lifetime of the
  // component: AI SDK 5+ recreates the underlying `Chat` whenever `id` changes,
  // which would drop an in-flight response the moment the first message
  // creates a real chat id. The real chat id travels in the request body.
  const fallbackChatId = useId()
  // `useState` with a lazy initialiser rather than a ref: the id is read during
  // render, and refs must not be read there.
  const [stableUseChatId] = useState(() => `session-${fallbackChatId}`)

  const isAuthenticated = true
  const systemPrompt = useMemo(
    () => user?.system_prompt || SYSTEM_PROMPT_DEFAULT,
    [user?.system_prompt]
  )

  // Store original attachments in a Map for UI display. Attachments are kept
  // out of the SDK messages on purpose: the model never needs them for these
  // local providers, and re-sending them on every turn is wasteful.
  // Limit to 100 messages to prevent memory leaks
  const MAX_ATTACHMENTS_MAP_SIZE = 100
  const attachmentsMapRef = useRef<Map<string, Attachment[]>>(new Map())

  const addAttachmentToMap = useCallback(
    (messageId: string, attachments: Attachment[]) => {
      setBounded(
        attachmentsMapRef.current,
        messageId,
        attachments,
        MAX_ATTACHMENTS_MAP_SIZE
      )
    },
    []
  )

  // Update attachments map when initialMessages change
  useEffect(() => {
    initialMessages.forEach(msg => {
      if (msg.experimental_attachments) {
        addAttachmentToMap(msg.id, msg.experimental_attachments)
      }
    })
  }, [initialMessages, addAttachmentToMap])

  const initialUiMessages = useMemo(
    () => initialMessages.map(messageToUIMessage),
    [initialMessages]
  )

  // Search params handling
  const searchParams = useSearchParams()
  const prompt = searchParams.get("prompt")

  // Handle errors directly in onError callback
  const handleError = useCallback((error: Error) => {
    console.error("[useChat handleError] Chat error:", error.message)
    const errorMsg = normalizeChatErrorMessage(error)

    // CRITICAL: Reset submitting state on error to unblock the UI
    // This ensures that even if handleFinish is never called, the user can try again
    isSubmittingRef.current = false
    setIsSubmitting(false)
    setRagStatus("error")

    toast({
      title: errorMsg,
      status: "error",
    })
  }, [])

  // Handle finish callback. Persistence happens server-side (the route writes
  // the assistant message before closing the stream), so this only re-reads it
  // to pick up the stored id and attachments.
  const handleFinish = useCallback(async () => {
    await refreshMessages()

    isSubmittingRef.current = false
    setIsSubmitting(false)
    setRagStatus("ready")
  }, [refreshMessages])

  const transport = useMemo(
    () => new DefaultChatTransport({ api: API_ROUTE_CHAT }),
    []
  )

  const {
    messages: uiMessages,
    status: chatStatus,
    error,
    regenerate,
    stop: chatStop,
    setMessages: setUiMessages,
    sendMessage,
    addToolApprovalResponse,
  } = useChat({
    id: stableUseChatId,
    messages: initialUiMessages,
    throttle: 50,
    transport,
    onFinish: handleFinish,
    onError: handleError,
    // A tool call marked `user-approval` pauses the stream; once the user
    // answers in the tool card, resume the request automatically.
    sendAutomaticallyWhen:
      lastAssistantMessageIsCompleteWithApprovalResponses,
  })

  // The rest of the app works with the flatter `Message` shape.
  const messages = useMemo(
    () => uiMessages.map(uiMessageToMessage),
    [uiMessages]
  )

  // Combined status
  const status = ragStatus !== "ready" ? ragStatus : chatStatus

  // Custom stop function that handles both RAG and regular chat
  const stop = useCallback(() => {
    chatStop()
    setRagStatus("ready")
    setIsSubmitting(false)
    isSubmittingRef.current = false
  }, [chatStop])

  // Handle search params on mount
  useEffect(() => {
    if (prompt && typeof window !== "undefined") {
      requestAnimationFrame(() => setInput(prompt))
    }
  }, [prompt])

  // Sync messages from initialMessages when they change
  useEffect(() => {
    // CRITICAL: Don't sync during streaming/submission - it will wipe out the assistant's response!
    if (status === 'streaming' || status === 'submitted' || isSubmitting) {
      return
    }

    // While a chat switch is loading, `initialMessages` still belongs to the
    // previous chat (the provider clears it right after the id changes). Syncing
    // then would briefly restore the old conversation.
    if (isMessagesLoading) {
      return
    }

    // CRITICAL: Don't sync when we have MORE messages than provider
    // This means we have unsaved streaming messages that are about to be saved by onFinish
    if (messages.length > initialMessages.length) {
      return
    }

    // Only update if initialMessages has MORE content than current messages
    if (initialMessages.length > messages.length) {
      // Double-check attachments are in the map (defensive)
      initialMessages.forEach(msg => {
        if (msg.experimental_attachments && !attachmentsMapRef.current.has(msg.id)) {
          console.warn('[useChat Sync] Attachment missing from map, storing now:', msg.id)
          addAttachmentToMap(msg.id, msg.experimental_attachments)
        }
      })

      setUiMessages(initialUiMessages)
    }
  }, [initialMessages.length, messages.length, initialUiMessages, setUiMessages, initialMessages, status, isSubmitting, isMessagesLoading, addAttachmentToMap])

  // Reset messages when switching chats with memory cleanup
  const prevMessagesLengthRef = useRef(0)

  /* eslint-disable react-hooks/set-state-in-effect -- these effects intentionally reset chat state when the route changes; there is no render-time equivalent for "abort the in-flight stream" */
  useEffect(() => {
    const previousChatId = prevChatIdRef.current
    if (previousChatId === chatId) {
      prevMessagesLengthRef.current = messages.length
      return
    }

    // A brand-new chat created by our own submit (home → id) must keep the
    // in-flight response; every other id change is a navigation.
    const isOwnNewChat =
      previousChatId === null && hasSentFirstMessageRef.current

    prevChatIdRef.current = chatId
    prevMessagesLengthRef.current = messages.length

    if (isOwnNewChat) return

    hasSentFirstMessageRef.current = false
    attachmentsMapRef.current.clear()

    if (status === 'streaming' || status === 'submitted') {
      stop()
    }
    // Drop the previous conversation immediately; the provider loads the new
    // chat's messages and the sync effect above installs them once it is done.
    setUiMessages([])
    setIsSubmitting(false)
  }, [chatId, messages.length, status, setUiMessages, stop])

  // Special effect: If we're on home page with no chatId and provider has no messages, clear local messages
  // BUT: Don't clear if we just submitted (give it 2 seconds to create the chat)
  useEffect(() => {
    const timeSinceLastSubmit = Date.now() - lastSubmitTimeRef.current
    const isRecentSubmit = timeSinceLastSubmit < 2000 // 2 seconds grace period

    // Only clear if NOT in RAG mode - RAG mode handles its own state
    if (chatId === null && initialMessages.length === 0 && messages.length > 0 && !isSubmitting && !isRecentSubmit && !activeCollectionId) {
      if (status === 'streaming' || status === 'submitted') {
        stop()
      }
      setUiMessages([])
      setIsSubmitting(false)
    }
  }, [chatId, initialMessages.length, messages.length, setUiMessages, stop, status, isSubmitting, activeCollectionId])
  /* eslint-enable react-hooks/set-state-in-effect */

  // Cleanup attachments map on unmount
  useEffect(() => {
    const attachmentsMap = attachmentsMapRef.current
    return () => {
      attachmentsMap.clear()
    }
  }, [])

  // Submit action with memory optimization
  const submit = useCallback(async () => {
    // Prevent concurrent submissions (race condition protection)
    if (isSubmittingRef.current) {
      return
    }

    // Debounce: Prevent submissions within 500ms of each other
    const now = Date.now()
    const timeSinceLastSubmit = now - lastSubmitTimeRef.current
    if (timeSinceLastSubmit < 500 && lastSubmitTimeRef.current > 0) {
      return
    }
    lastSubmitTimeRef.current = now

    isSubmittingRef.current = true
    setIsSubmitting(true)
    hasSentFirstMessageRef.current = true

    const uid = await getOrCreateGuestUserId()
    if (!uid) {
      isSubmittingRef.current = false
      setIsSubmitting(false)
      return
    }

    // Track if this is a new chat creation (we're on home page)
    const isNewChat = !chatId

    // Store the chatId to use for this submission
    let activeChatId = chatId

    // For new chats, create chat and update URL + context
    if (isNewChat) {
      const currentChatId = await ensureChatExists(uid, input)
      if (!currentChatId) {
        isSubmittingRef.current = false
        setIsSubmitting(false)
        return
      }

      // Use the newly created chatId
      activeChatId = currentChatId

      // Persist current enableSearch for the new chatId before setChatId triggers
      // the useEffect that reads localStorage — otherwise it defaults to false
      localStorage.setItem(`web-search:${currentChatId}`, String(enableSearch))

      // Update chatId in context FIRST
      setChatId(currentChatId)

      // Navigate immediately to the new chat using replaceState to avoid full page reload
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', `/c/${currentChatId}`)
      }

      // Bump chat to ensure it appears in sidebar
      bumpChat(currentChatId)

      // Continue to send message immediately (no return)
    }

    // For both new and existing chats, continue with normal flow
    // Save message content before clearing
    const messageContent = input

    // Clear input immediately for better UX
    setInput("")
    clearDraft()

    // Copy files reference before clearing
    const submittedFiles = files.slice() // Shallow copy
    setFiles([])

    try {
      if (messageContent.length > MESSAGE_MAX_LENGTH) {
        toast({
          title: `The message you submitted was too long, please submit something shorter. (Max ${MESSAGE_MAX_LENGTH} characters)`,
          status: "error",
        })
        isSubmittingRef.current = false
        setIsSubmitting(false)
        return
      }

      let attachments: Attachment[] | null = []
      if (submittedFiles.length > 0) {
        attachments = await handleFileUploads()
        if (attachments === null) {
          isSubmittingRef.current = false
          setIsSubmitting(false)
          return
        }
      }

      const userMessageId = crypto.randomUUID()
      if (attachments && attachments.length > 0) {
        addAttachmentToMap(userMessageId, attachments)
      }

      const options = {
        body: {
          chatId: activeChatId!,
          userId: uid,
          model: selectedModel,
          isAuthenticated,
          systemPrompt: systemPrompt || SYSTEM_PROMPT_DEFAULT,
          enableSearch,
          enableLocalTools: aiSettings.enableLocalTools,
          ...(attachments && attachments.length > 0 ? { attachments } : {}),
          // A selected collection routes the request through the server's RAG
          // branch even when the model itself is not a `rag:` model. This is
          // the same code path as `rag:` models, so tools, persistence and the
          // stream format stay identical.
          ...(activeCollectionId ? { ragCollectionId: activeCollectionId } : {}),
          ...(activeCollectionId ? { ragSettings } : {}),
          aiSettings: {
            // LLM generation
            temperature: aiSettings.temperature,
            maxTokens: aiSettings.maxTokens,
            topP: aiSettings.topP,
            frequencyPenalty: aiSettings.frequencyPenalty,
            presencePenalty: aiSettings.presencePenalty,
            enableWebSearch: aiSettings.enableWebSearch,
            // RAG retrieval
            enableGraphRAG: aiSettings.enableGraphRAG,
            graphExpansionDepth: aiSettings.graphExpansionDepth,
            graphAlpha: aiSettings.graphAlpha,
            enableHyDE: aiSettings.enableHyDE,
            hydeFusion: aiSettings.hydeFusion,
            numHypotheticalDocs: aiSettings.numHypotheticalDocs,
            enableMultiQuery: aiSettings.enableMultiQuery,
            numQueryVariations: aiSettings.numQueryVariations,
            // Advanced retrieval
            enableMultiHop: aiSettings.enableMultiHop,
            maxHops: aiSettings.maxHops,
            enableContrastive: aiSettings.enableContrastive,
            enableMMR: aiSettings.enableMMR,
            mmrLambda: aiSettings.mmrLambda,
            enableAdaptiveAlpha: aiSettings.enableAdaptiveAlpha,
            // Multilingual
            enableMultilingual: aiSettings.enableMultilingual,
            queryLanguage: aiSettings.queryLanguage,
            useMultilingualEmbeddings: aiSettings.useMultilingualEmbeddings,
            useMultilingualBM25: aiSettings.useMultilingualBM25,
            useMultilingualHyDE: aiSettings.useMultilingualHyDE,
            useMultilingualClassifier: aiSettings.useMultilingualClassifier,
            detectLanguage: aiSettings.detectLanguage,
          },
        },
      }

      await sendMessage(
        {
          id: userMessageId,
          role: "user",
          parts: [{ type: "text", text: messageContent }],
        },
        options
      )

      // NOTE: We don't persist the user message here because the API route
      // already does it (logUserMessage).

      // Don't reset isSubmitting here - it will be reset by handleFinish when streaming completes
    } catch (error) {
      console.error('Submit error:', error)
      toast({ title: "Failed to send message", status: "error" })
      // Only reset isSubmitting on error - on success, handleFinish will reset it
      setIsSubmitting(false)
      setRagStatus("error")
    }
  }, [
    files,
    input,
    ensureChatExists,
    handleFileUploads,
    selectedModel,
    isAuthenticated,
    systemPrompt,
    enableSearch,
    sendMessage,
    clearDraft,
    bumpChat,
    chatId,
    setChatId,
    setFiles,
    activeCollectionId,
    ragSettings,
    aiSettings,
    addAttachmentToMap,
  ])

  // Request options shared by regeneration and edit: they depend on the active
  // chat/model/settings, not on the messages themselves.
  const buildRegenerateOptions = useCallback(async () => {
    const uid = await getOrCreateGuestUserId()
    if (!uid) return null

    return {
      body: {
        chatId,
        userId: uid,
        model: selectedModel,
        isAuthenticated,
        systemPrompt: systemPrompt || SYSTEM_PROMPT_DEFAULT,
        enableSearch,
        enableLocalTools: aiSettings.enableLocalTools,
        ...(activeCollectionId ? { ragCollectionId: activeCollectionId } : {}),
        ...(activeCollectionId ? { ragSettings } : {}),
        aiSettings: {
          // LLM generation
          temperature: aiSettings.temperature,
          maxTokens: aiSettings.maxTokens,
          topP: aiSettings.topP,
          frequencyPenalty: aiSettings.frequencyPenalty,
          presencePenalty: aiSettings.presencePenalty,
          enableWebSearch: aiSettings.enableWebSearch,
          // RAG retrieval
          enableGraphRAG: aiSettings.enableGraphRAG,
          graphExpansionDepth: aiSettings.graphExpansionDepth,
          graphAlpha: aiSettings.graphAlpha,
          enableHyDE: aiSettings.enableHyDE,
          hydeFusion: aiSettings.hydeFusion,
          numHypotheticalDocs: aiSettings.numHypotheticalDocs,
          enableMultiQuery: aiSettings.enableMultiQuery,
          numQueryVariations: aiSettings.numQueryVariations,
          // Advanced retrieval
          enableMultiHop: aiSettings.enableMultiHop,
          maxHops: aiSettings.maxHops,
          enableContrastive: aiSettings.enableContrastive,
          enableMMR: aiSettings.enableMMR,
          mmrLambda: aiSettings.mmrLambda,
          enableAdaptiveAlpha: aiSettings.enableAdaptiveAlpha,
          // Multilingual
          enableMultilingual: aiSettings.enableMultilingual,
          queryLanguage: aiSettings.queryLanguage,
          useMultilingualEmbeddings: aiSettings.useMultilingualEmbeddings,
          useMultilingualBM25: aiSettings.useMultilingualBM25,
          useMultilingualHyDE: aiSettings.useMultilingualHyDE,
          useMultilingualClassifier: aiSettings.useMultilingualClassifier,
          detectLanguage: aiSettings.detectLanguage,
        },
      },
    }
  }, [
    chatId,
    selectedModel,
    isAuthenticated,
    systemPrompt,
    enableSearch,
    activeCollectionId,
    ragSettings,
    aiSettings,
  ])

  // Handle reload - regenerate the last assistant answer
  const handleReload = useCallback(async () => {
    if (messages.length === 0) return

    // Find the last assistant message
    const lastMessage = messages[messages.length - 1]
    if (lastMessage.role !== 'assistant') {
      toast({ title: "Nothing to regenerate — last message is not from the assistant.", status: "error" })
      return
    }

    const options = await buildRegenerateOptions()
    if (!options) return

    try {
      // Regeneration replaces the previous answer: drop it from the database so
      // that refreshing the chat does not show both the old and the new one.
      if (chatId) {
        await deleteMessagesByIds(chatId, [lastMessage.id]).catch((error) => {
          console.error('Failed to delete previous assistant message:', error)
        })
        attachmentsMapRef.current.delete(lastMessage.id)
      }

      await regenerate(options)
    } catch (error) {
      handleError(error as Error)
    }
  }, [messages, buildRegenerateOptions, chatId, regenerate, handleError])

  // Keep the local UI state and the messages provider in sync after a mutation.
  // `nextUi` is derived from the live SDK messages so untouched turns keep their
  // tool/reasoning parts (converting the whole list would drop them).
  const applyMessageMutation = useCallback(
    (next: Message[], nextUi: UIMessage[]) => {
      const keptIds = new Set(next.map((message) => message.id))
      for (const id of attachmentsMapRef.current.keys()) {
        if (!keptIds.has(id)) attachmentsMapRef.current.delete(id)
      }

      setUiMessages(nextUi)
      onMessagesMutated?.(next)
    },
    [setUiMessages, onMessagesMutated]
  )

  const handleDelete = useCallback(
    async (id: string) => {
      if (!chatId) return

      const index = messages.findIndex((message) => message.id === id)
      if (index === -1) return

      // A user message and the answer that directly follows it form a pair:
      // deleting just the question would leave an orphaned answer.
      const idsToDelete = [messages[index].id]
      if (messages[index + 1]?.role === 'assistant') {
        idsToDelete.push(messages[index + 1].id)
      }

      const deleted = new Set(idsToDelete)
      const next = messages.filter((message) => !deleted.has(message.id))
      const nextUi = uiMessages.filter((message) => !deleted.has(message.id))

      try {
        await deleteMessagesByIds(chatId, idsToDelete)
      } catch (error) {
        console.error('Failed to delete message:', error)
        toast({ title: "Failed to delete message", status: "error" })
        return
      }

      applyMessageMutation(next, nextUi)
    },
    [chatId, messages, uiMessages, applyMessageMutation]
  )

  const handleEdit = useCallback(
    async (id: string, newText: string) => {
      if (!chatId) return

      const content = newText.trim()
      const index = messages.findIndex((message) => message.id === id)
      if (index === -1 || !content) return

      // Editing invalidates everything after the edited message.
      const edited: Message = { ...messages[index], content }
      const next: Message[] = [...messages.slice(0, index), edited]
      const nextUi: UIMessage[] = [
        ...uiMessages.slice(0, index),
        messageToUIMessage(edited),
      ]

      try {
        await updateMessageContent(chatId, id, content, { truncateAfter: true })
      } catch (error) {
        console.error('Failed to update message:', error)
        toast({ title: "Failed to update message", status: "error" })
        return
      }

      applyMessageMutation(next, nextUi)

      // Answer the edited question again. `setUiMessages` above updates the
      // chat state synchronously, so `regenerate` sends the new text.
      const options = await buildRegenerateOptions()
      if (!options) return

      try {
        await regenerate(options)
      } catch (error) {
        handleError(error as Error)
      }
    },
    [
      chatId,
      messages,
      uiMessages,
      applyMessageMutation,
      buildRegenerateOptions,
      regenerate,
      handleError,
    ]
  )


  // Approve or deny a pending tool call from the tool card. The SDK resumes
  // the request by itself (`sendAutomaticallyWhen` above); it only needs the
  // same request body so the route knows which chat/model to use.
  const handleToolApproval = useCallback(
    async (approvalId: string, approved: boolean) => {
      const options = await buildRegenerateOptions()
      try {
        await addToolApprovalResponse({
          id: approvalId,
          approved,
          ...(options ? { options } : {}),
        })
      } catch (error) {
        handleError(error as Error)
      }
    },
    [addToolApprovalResponse, buildRegenerateOptions, handleError]
  )

  // Handle input change
  const { setDraftValue } = useChatDraft(chatId)
  const handleInputChange = useCallback(
    (value: string) => {
      setInput(value)
      setDraftValue(value)
    },
    [setDraftValue]
  )

  // Merge messages with their stored attachments for display.
  //
  // Known soundness caveat: this reads a ref inside a memo keyed on `messages`,
  // so a write to the map that is NOT accompanied by a change to `messages`
  // would not be picked up until the next render. Every current writer (the
  // initialMessages effect, submit, the chatId effect) does change `messages`,
  // so this holds in practice — but making the map reactive would be the real
  // fix if a writer is ever added that does not.
  /* eslint-disable react-hooks/refs -- see the caveat above */
  const messagesWithAttachments = useMemo(() => {
    return messages.map(msg => {
      const attachments = attachmentsMapRef.current.get(msg.id)
      if (attachments) {
        return {
          ...msg,
          experimental_attachments: attachments
        }
      }
      return msg
    })
  }, [messages])
  /* eslint-enable react-hooks/refs */

  return {
    // Chat state
    messages: messagesWithAttachments,
    input,
    status,
    error,
    reload: handleReload, // Use wrapped reload function
    stop,
    setMessages: setUiMessages,
    setInput,
    isAuthenticated,
    systemPrompt,
    hasSentFirstMessageRef,

    // Component state
    isSubmitting,
    setIsSubmitting,
    enableSearch,
    setEnableSearch,

    // Actions
    submit,
    handleReload,
    handleDelete,
    handleEdit,
    handleToolApproval,
    handleInputChange,
  }
}
