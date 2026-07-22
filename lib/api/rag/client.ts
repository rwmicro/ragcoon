/**
 * Shared plumbing for the RAG API client.
 *
 * Every call goes through the Next.js proxy at `app/api/rag/[...path]` rather
 * than straight to the Python backend: the browser has no business knowing (or
 * being able to reach) an internal service address. Paths below therefore
 * mirror the backend's own routes one-for-one.
 */

/**
 * RAG API Client
 *
 * Talks to the Python RAG backend through the Next.js proxy at
 * `app/api/rag/[...path]`, never to the backend directly: the browser has no
 * business knowing (or being able to reach) an internal service address. Paths
 * below therefore mirror the backend's own routes one-for-one.
 */

export const RAG_API_URL = "/api/rag"

/**
 * Shared ingestion options common to file / URL / async ingestion endpoints.
 */
export type IngestOptions = Partial<{
  collection_id: string
  collection_title: string
  llm_model: string
  chunk_size: number
  chunk_overlap: number
  chunking_strategy: "semantic" | "recursive" | "markdown" | "smart"
  embedding_model: string
  embedding_provider: "ollama" | "huggingface" | "auto"
  use_ollama_embedding: boolean
  use_hybrid_embedding: boolean
  use_adaptive_fusion: boolean
  structural_weight: number
  reranker_model: string
}>

/**
 * Append the shared ingestion options to a FormData payload. Only defined
 * values are appended; booleans/numbers are stringified. Note the backend
 * expects `embedding_model` to be sent as `embedding_model_name`.
 */
export function appendIngestOptions(formData: FormData, opts: IngestOptions): void {
  const append = (key: string, value: string | number | boolean | undefined) => {
    if (value !== undefined) formData.append(key, String(value))
  }

  append("collection_id", opts.collection_id)
  append("collection_title", opts.collection_title)
  append("llm_model", opts.llm_model)
  append("chunk_size", opts.chunk_size)
  append("chunk_overlap", opts.chunk_overlap)
  append("chunking_strategy", opts.chunking_strategy)
  append("embedding_model_name", opts.embedding_model)
  append("embedding_provider", opts.embedding_provider)
  append("use_ollama_embedding", opts.use_ollama_embedding)
  append("use_hybrid_embedding", opts.use_hybrid_embedding)
  append("use_adaptive_fusion", opts.use_adaptive_fusion)
  append("structural_weight", opts.structural_weight)
  append("reranker_model", opts.reranker_model)
}
