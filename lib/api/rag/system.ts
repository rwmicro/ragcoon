/** RAG API client — stats, health, models and query logs. */

import { RAG_API_URL } from "./client"

export interface RAGStats {
  total_chunks: number
  total_files: number
  embedding_model: string
  llm_model?: string
  vector_store_type: string
  cache_stats: Record<string, unknown>
}

/**
 * Get RAG system statistics
 */
export async function getRAGStats(): Promise<RAGStats> {
  const response = await fetch(`${RAG_API_URL}/stats`)

  if (!response.ok) {
    throw new Error(`Failed to get stats: ${response.statusText}`)
  }

  return response.json()
}

/**
 * Clear all caches
 */
export async function clearCache(): Promise<{ success: boolean; message: string }> {
  const response = await fetch(`${RAG_API_URL}/cache`, {
    method: "DELETE",
  })

  if (!response.ok) {
    throw new Error(`Failed to clear cache: ${response.statusText}`)
  }

  return response.json()
}

/**
 * Health check
 */
export async function healthCheck(): Promise<{ status: string }> {
  const response = await fetch(RAG_API_URL)

  if (!response.ok) {
    throw new Error("Backend not responding")
  }

  return response.json()
}

/**
 * Model Management Types
 */
export interface RAGModel {
  name: string
  type: "embedding" | "reranker"
  dimension?: number
  provider: "huggingface" | "ollama"
}

export interface RAGHealthStatus {
  status: "healthy" | "degraded" | "unhealthy"
  ollama_available: boolean
  vector_store_healthy: boolean
  models_loaded: string[]
  issues?: string[]
  /** Server-resolved backend address, present when the proxy reports it. */
  backendUrl?: string
}

/**
 * List available models
 */
export async function listModels(): Promise<RAGModel[]> {
  const response = await fetch(`${RAG_API_URL}/models`)

  if (!response.ok) {
    throw new Error(`Failed to list models: ${response.statusText}`)
  }

  return response.json()
}

/**
 * Check health status of RAG system
 */
export async function checkHealth(): Promise<RAGHealthStatus> {
  try {
    const response = await fetch(`${RAG_API_URL}/health/models`)

    if (!response.ok) {
      // A 502 from the proxy carries the server-resolved backend address and
      // the underlying connection error — far more actionable than a generic
      // "failed to connect", so surface it rather than dropping it.
      const body = await response.json().catch(() => null)
      const detail = [body?.backendUrl, body?.details]
        .filter(Boolean)
        .join(" — ")

      return {
        status: "unhealthy",
        ollama_available: false,
        vector_store_healthy: false,
        models_loaded: [],
        issues: [detail || "Failed to connect to backend"],
        backendUrl: body?.backendUrl,
      }
    }

    return response.json()
  } catch (error) {
    return {
      status: "unhealthy",
      ollama_available: false,
      vector_store_healthy: false,
      models_loaded: [],
      issues: [error instanceof Error ? error.message : "Unknown error"],
    }
  }
}

/**
 * Pull a model from Ollama
 */
export async function pullModel(model: string): Promise<{ success: boolean; message: string }> {
  const response = await fetch(`${RAG_API_URL}/models/pull`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model }),
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`Failed to pull model: ${error}`)
  }

  return response.json()
}

/**
 * Query Logs Types
 */
export interface RAGQueryLog {
  query_id: string
  timestamp: string
  collection_id: string
  query: string
  query_contextualized?: string
  routing_decision?: string
  retrieval_strategy?: string
  num_sources: number
  avg_score: number
  retrieval_time_ms: number
  rerank_time_ms?: number
  generation_time_ms: number
  total_time_ms: number
}

/**
 * Get query logs
 */
export async function getQueryLogs(
  collectionId?: string,
  limit: number = 100
): Promise<RAGQueryLog[]> {
  const params = new URLSearchParams()
  if (collectionId) params.append("collection_id", collectionId)
  params.append("limit", String(limit))

  const response = await fetch(`${RAG_API_URL}/stats/queries?${params}`)

  if (!response.ok) {
    throw new Error(`Failed to get query logs: ${response.statusText}`)
  }

  const data = await response.json()
  // Backend returns {logs: [...], stats: {...}}, extract just the logs array
  return Array.isArray(data) ? data : (data?.logs || [])
}
