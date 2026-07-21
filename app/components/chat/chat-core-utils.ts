import type { AISettings } from "@/lib/ai-settings-store/provider"

/**
 * Pure helpers extracted from `use-chat-core`.
 *
 * That hook mixes React state, refs and effects with a fair amount of plain
 * data-shuffling. The data-shuffling is what benefits from tests, so it lives
 * here where it can be exercised without mounting a chat.
 */

/**
 * Fold the advanced AI settings into the RAG settings sent to the backend.
 *
 * The two stores use different naming conventions — camelCase in the UI store,
 * snake_case in the backend payload — so this is where they are reconciled.
 */
export function mergeRagSettings<T extends object>(
  ragSettings: T,
  aiSettings: AISettings
) {
  return {
    ...ragSettings,
    // Graph RAG
    use_graph_rag: aiSettings.enableGraphRAG,
    graph_expansion_depth: aiSettings.graphExpansionDepth,
    graph_alpha: aiSettings.graphAlpha,
    // HyDE / multi-query
    use_hyde: aiSettings.enableHyDE,
    hyde_fusion: aiSettings.hydeFusion,
    num_hypothetical_docs: aiSettings.numHypotheticalDocs,
    use_multi_query: aiSettings.enableMultiQuery,
    num_query_variations: aiSettings.numQueryVariations,
    // Multilingual
    enable_multilingual: aiSettings.enableMultilingual,
    query_language: aiSettings.queryLanguage,
    use_multilingual_embeddings: aiSettings.useMultilingualEmbeddings,
    use_multilingual_bm25: aiSettings.useMultilingualBM25,
    use_multilingual_hyde: aiSettings.useMultilingualHyDE,
    use_multilingual_classifier: aiSettings.useMultilingualClassifier,
    detect_language: aiSettings.detectLanguage,
    // Advanced retrieval
    enable_multi_hop: aiSettings.enableMultiHop,
    max_hops: aiSettings.maxHops,
    enable_contrastive: aiSettings.enableContrastive,
    enable_mmr: aiSettings.enableMMR,
    mmr_lambda: aiSettings.mmrLambda,
    enable_adaptive_alpha: aiSettings.enableAdaptiveAlpha,
  }
}

/**
 * Drop `experimental_attachments` before handing messages to the AI SDK.
 *
 * The SDK turns those into `tool_result` parts, which its own validator then
 * rejects; the UI keeps the attachments separately (see the attachments map).
 */
export function stripAttachments<T extends { id: string }>(
  messages: T[]
): Omit<T, "experimental_attachments">[] {
  return messages.map((msg) => {
    const { experimental_attachments, ...rest } = msg as T & {
      experimental_attachments?: unknown
    }
    return rest
  })
}

/**
 * Insert into a Map while capping its size, evicting the oldest entry first.
 *
 * The attachments map is keyed by message id and would otherwise grow for the
 * lifetime of the page — a slow leak on long conversations.
 */
export function setBounded<K, V>(
  map: Map<K, V>,
  key: K,
  value: V,
  maxSize: number
): Map<K, V> {
  if (!map.has(key) && map.size >= maxSize) {
    const oldest = map.keys().next()
    if (!oldest.done) {
      map.delete(oldest.value)
    }
  }
  map.set(key, value)
  return map
}

/**
 * Turn a chat error into something worth showing a user.
 *
 * The SDK surfaces bare transport failures as "fetch failed" / "An error
 * occurred", which tell the reader nothing actionable.
 */
export function normalizeChatErrorMessage(error: Error): string {
  const message = error.message?.trim()

  if (!message || message === "An error occurred" || message === "fetch failed") {
    return "Something went wrong. Please try again."
  }

  return message
}
