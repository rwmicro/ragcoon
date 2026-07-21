/** RAG API client — querying and evaluation. */

import { RAG_API_URL } from "./client"

/**
 * RAG Query Types
 */
export interface RAGQueryRequest {
  query: string
  collection_id: string
  conversation_history?: Array<{ role: string; content: string }>
  top_k?: number
  use_hybrid_search?: boolean
  use_reranking?: boolean
  use_multi_query?: boolean
  use_hyde?: boolean
  use_graph_rag?: boolean
  auto_route?: boolean
  show_debug?: boolean

  // Multilingual features
  enable_multilingual?: boolean
  query_language?: string | null
  use_multilingual_embeddings?: boolean
  use_multilingual_bm25?: boolean
  use_multilingual_hyde?: boolean
  use_multilingual_classifier?: boolean
  detect_language?: boolean
}

export interface RAGSource {
  content: string
  metadata: {
    filename: string
    page?: number
    chunk_index?: number
    title?: string
    url?: string
  }
  score: number
}

export interface RAGQueryResponse {
  answer: string
  sources: RAGSource[]
  metadata?: {
    detected_language?: string
    language_confidence?: number
    query_classification?: {
      query_type: string
      confidence: number
      language: string
      entities: unknown[]
      has_negation: boolean
      suggested_strategy: string
    }
    [key: string]: unknown
  }
  debug_info?: {
    query_contextualized?: string
    routing_decision?: string
    retrieval_strategy?: string
    retrieval_time_ms?: number
    rerank_time_ms?: number
    generation_time_ms?: number
    total_time_ms?: number
  }
}

/**
 * Query the RAG system (non-streaming)
 */
export async function query(request: RAGQueryRequest): Promise<RAGQueryResponse> {
  const response = await fetch(`${RAG_API_URL}/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`Query failed: ${error}`)
  }

  return response.json()
}

/**
 * Evaluation
 */
/** Evaluation payloads are defined by the backend and passed through as-is. */
export type EvaluationDataset = Record<string, unknown>
export type EvaluationResult = Record<string, unknown>

export async function evaluate(
  collectionId: string,
  dataset?: EvaluationDataset
): Promise<EvaluationResult> {
  const response = await fetch(`${RAG_API_URL}/evaluate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      collection_id: collectionId,
      dataset,
    }),
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`Evaluation failed: ${error}`)
  }

  return response.json()
}
