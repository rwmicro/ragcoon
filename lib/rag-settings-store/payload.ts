import type { AISettings } from "@/lib/ai-settings-store/provider"
import type { LLMSettings, RAGSettings, RetrievalSettings } from "./types"
import { DEFAULT_LLM_SETTINGS, DEFAULT_RETRIEVAL_SETTINGS } from "./types"

/**
 * Single source of truth for the payload sent to the Python backend's
 * `/query/stream`.
 *
 * Both RAG entry points — a `rag:<collection>` model and the collection
 * selector in the chat input — go through this builder, so the dashboard's
 * retrieval settings actually reach the backend instead of being overridden
 * by hardcoded values in the route or by a second settings store.
 */

/** Accepts the full persisted settings or any partial slice of them. */
export type RagSettingsInput =
  | (Partial<Omit<RAGSettings, "retrieval" | "llm">> & {
      retrieval?: Partial<RetrievalSettings>
      llm?: Partial<LLMSettings>
    })
  | null
  | undefined

export interface RagQueryPayload {
  query: string
  collection_id: string | null
  conversation_history?: Array<{ role: string; content: string }>

  // Retrieval
  top_k: number
  use_hybrid_search: boolean
  use_reranking: boolean
  use_compression: boolean
  auto_route: boolean

  // Query expansion
  use_multi_query: boolean
  num_query_variations: number
  use_hyde: boolean
  hyde_fusion: "average" | "max" | "rrf"
  num_hypothetical_docs: number

  // Graph / advanced retrieval
  use_graph_rag: boolean
  graph_expansion_depth: number
  graph_alpha: number
  enable_multi_hop: boolean
  max_hops: number
  enable_contrastive: boolean
  enable_mmr: boolean
  mmr_lambda: number
  use_adaptive_fusion: boolean

  // Multilingual
  enable_multilingual: boolean
  query_language: string | null
  use_multilingual_embeddings: boolean
  use_multilingual_bm25: boolean
  use_multilingual_hyde: boolean
  use_multilingual_classifier: boolean
  detect_language: boolean

  // Generation
  temperature: number
  max_tokens: number
  system_prompt?: string
  llm_model?: string
  llm_provider?: string
  llm_base_url_override?: string
  llm_timeout?: number
  stream: boolean
}

const clamp = (value: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

const clampInt = (value: unknown, min: number, max: number, fallback: number): number =>
  Math.round(clamp(value, min, max, fallback))

const FUSIONS = new Set(["average", "max", "rrf"] as const)

/** Per-request LLM overrides accepted by `/api/chat` (not persisted in the store). */
export type AiOverrides = Partial<AISettings> & {
  llmModelOverride?: string
  llmProvider?: string
  llmBaseUrlOverride?: string
  llmTimeout?: number
}

export interface BuildRagQueryPayloadOptions {
  ragSettings?: RagSettingsInput
  aiSettings?: AiOverrides | null
  query: string
  collectionId?: string | null
  conversationHistory?: Array<{ role: string; content: string }>
  /** Explicit system prompt (the chat's), taking precedence over the store's. */
  systemPrompt?: string
  stream?: boolean
}

export function buildRagQueryPayload({
  ragSettings,
  aiSettings,
  query,
  collectionId,
  conversationHistory,
  systemPrompt,
  stream = true,
}: BuildRagQueryPayloadOptions): RagQueryPayload {
  const retrieval: RetrievalSettings = {
    ...DEFAULT_RETRIEVAL_SETTINGS,
    ...(ragSettings?.retrieval ?? {}),
  }
  const llm: LLMSettings = {
    ...DEFAULT_LLM_SETTINGS,
    ...(ragSettings?.llm ?? {}),
  }

  // The retrieval dashboard owns the strategy; the legacy AI-settings toggles
  // can only *enable* a feature, never silently disable the user's choice.
  const useHyde = retrieval.strategy === "hyde" || aiSettings?.enableHyDE === true
  const useMultiQuery =
    retrieval.strategy === "multi-query" || aiSettings?.enableMultiQuery === true
  const useGraphRag =
    retrieval.strategy === "graph-rag" || aiSettings?.enableGraphRAG === true

  const fusion = FUSIONS.has(retrieval.hydeFusion as "average" | "max" | "rrf")
    ? retrieval.hydeFusion
    : "rrf"

  const effectiveSystemPrompt =
    (systemPrompt && systemPrompt.trim()) ||
    (llm.systemPrompt && llm.systemPrompt.trim()) ||
    undefined

  return {
    query,
    collection_id: collectionId ?? null,
    ...(conversationHistory && conversationHistory.length > 0
      ? { conversation_history: conversationHistory }
      : {}),

    top_k: clampInt(retrieval.topK, 1, 50, DEFAULT_RETRIEVAL_SETTINGS.topK),
    use_hybrid_search: Boolean(retrieval.hybridSearch),
    use_reranking: Boolean(retrieval.useReranking),
    // Compression is not exposed in the retrieval store; keep the historical
    // default (off) rather than inventing a setting for it.
    use_compression: false,
    auto_route: Boolean(retrieval.autoRoute),

    use_multi_query: useMultiQuery,
    num_query_variations: clampInt(
      retrieval.numQueryVariations,
      1,
      10,
      DEFAULT_RETRIEVAL_SETTINGS.numQueryVariations
    ),
    use_hyde: useHyde,
    hyde_fusion: fusion,
    num_hypothetical_docs: clampInt(
      retrieval.numHypotheticalDocs,
      1,
      10,
      DEFAULT_RETRIEVAL_SETTINGS.numHypotheticalDocs
    ),

    use_graph_rag: useGraphRag,
    graph_expansion_depth: clampInt(
      aiSettings?.graphExpansionDepth ?? retrieval.graphExpansionDepth,
      1,
      5,
      DEFAULT_RETRIEVAL_SETTINGS.graphExpansionDepth
    ),
    graph_alpha: clamp(
      aiSettings?.graphAlpha ?? retrieval.graphAlpha,
      0,
      1,
      DEFAULT_RETRIEVAL_SETTINGS.graphAlpha
    ),
    enable_multi_hop: aiSettings?.enableMultiHop === true,
    max_hops: clampInt(aiSettings?.maxHops, 1, 5, 2),
    enable_contrastive: aiSettings?.enableContrastive === true,
    enable_mmr: aiSettings?.enableMMR === true,
    mmr_lambda: clamp(aiSettings?.mmrLambda, 0, 1, 0.5),
    use_adaptive_fusion: aiSettings?.enableAdaptiveAlpha === true,

    enable_multilingual: retrieval.enableMultilingual,
    query_language: retrieval.queryLanguage ?? null,
    use_multilingual_embeddings: retrieval.useMultilingualEmbeddings,
    use_multilingual_bm25: retrieval.useMultilingualBM25,
    use_multilingual_hyde: retrieval.useMultilingualHyDE,
    use_multilingual_classifier: retrieval.useMultilingualClassifier,
    detect_language: retrieval.detectLanguage,

    temperature: clamp(llm.temperature, 0, 2, DEFAULT_LLM_SETTINGS.temperature),
    max_tokens: clampInt(llm.maxTokens, 1, 32_768, DEFAULT_LLM_SETTINGS.maxTokens),
    ...(effectiveSystemPrompt ? { system_prompt: effectiveSystemPrompt } : {}),
    ...(aiSettings?.llmModelOverride || llm.model
      ? { llm_model: aiSettings?.llmModelOverride || llm.model }
      : {}),
    ...(aiSettings?.llmProvider
      ? { llm_provider: aiSettings.llmProvider }
      : {}),
    ...(aiSettings?.llmBaseUrlOverride
      ? { llm_base_url_override: aiSettings.llmBaseUrlOverride }
      : {}),
    ...(aiSettings?.llmTimeout
      ? { llm_timeout: clampInt(aiSettings.llmTimeout, 1_000, 600_000, 120_000) }
      : {}),
    stream,
  }
}
