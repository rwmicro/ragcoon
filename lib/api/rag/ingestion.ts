/** RAG API client — ingesting files, URLs and folders, sync and async. */

import { RAG_API_URL } from "./client"
import { appendIngestOptions } from "./client"

export interface UploadFileRequest {
  file: File
  collection_id?: string
  collection_title?: string
  llm_model?: string
  chunk_size?: number
  chunk_overlap?: number
  chunking_strategy?: "semantic" | "recursive" | "markdown" | "smart"
  embedding_model?: string
  embedding_provider?: "ollama" | "huggingface" | "auto"
  use_ollama_embedding?: boolean
  use_hybrid_embedding?: boolean
  use_adaptive_fusion?: boolean
  structural_weight?: number
  reranker_model?: string
}

export interface UploadFileResponse {
  success: boolean
  message: string
  stats: {
    filename: string
    num_chunks: number
    doc_type: string
    embedding_model: string
  }
}

/**
 * Upload and ingest a file into the RAG system
 */
export async function uploadFile(request: UploadFileRequest): Promise<UploadFileResponse> {
  const formData = new FormData()
  formData.append("file", request.file)
  appendIngestOptions(formData, request)

  const response = await fetch(`${RAG_API_URL}/ingest/file`, {
    method: "POST",
    body: formData,
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`Upload failed: ${error}`)
  }
  return response.json()
}

export interface IngestUrlRequest {
  url: string
  collection_id?: string
  collection_title: string
  llm_model?: string
  chunk_size?: number
  chunk_overlap?: number
  chunking_strategy?: "semantic" | "recursive" | "markdown" | "smart"
  embedding_model?: string
  embedding_provider?: "ollama" | "huggingface" | "auto"
  use_ollama_embedding?: boolean
  use_hybrid_embedding?: boolean
  use_adaptive_fusion?: boolean
  structural_weight?: number
  reranker_model?: string
}

/**
 * Ingest content from a URL
 */
export async function ingestUrl(request: IngestUrlRequest): Promise<UploadFileResponse> {
  const formData = new FormData()
  formData.append("url", request.url)
  appendIngestOptions(formData, request)

  const response = await fetch(`${RAG_API_URL}/ingest/url`, {
    method: "POST",
    body: formData,
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`URL ingestion failed: ${error}`)
  }

  return response.json()
}

/**
 * Ingest directory (all files in backend/data/corpus/)
 */
export interface IngestFolderRequest {
  folder_path: string
  collection_title: string
  collection_id?: string
  recursive?: boolean
  chunk_size?: number
  chunk_overlap?: number
  chunking_strategy?: "semantic" | "recursive" | "markdown" | "smart"
}

export async function ingestFolder(
  request: IngestFolderRequest
): Promise<{ job_id: string; status: string }> {
  const response = await fetch(`${RAG_API_URL}/ingest/folder`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      folder_path: request.folder_path,
      collection_title: request.collection_title,
      collection_id: request.collection_id,
      recursive: request.recursive ?? true,
      chunk_size: request.chunk_size ?? 450,
      chunk_overlap: request.chunk_overlap ?? 80,
      chunking_strategy: request.chunking_strategy ?? "semantic",
    }),
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`Folder ingestion failed: ${error}`)
  }

  return response.json()
}

// ─── Async ingestion ────────────────────────────────────────────────────────

export interface AsyncIngestionJob {
  job_id: string
  status: "queued" | "processing" | "completed" | "failed"
  progress: number          // 0.0 – 1.0
  result?: {
    num_chunks: number
    collection_id?: string
  }
  error?: string
  created_at?: string
  updated_at?: string
}

/**
 * Upload a file using the async ingestion endpoint.
 * Returns a job_id that can be polled with getIngestionJob().
 */
export async function uploadFileAsync(
  request: UploadFileRequest
): Promise<AsyncIngestionJob> {
  const formData = new FormData()
  formData.append("file", request.file)
  appendIngestOptions(formData, request)

  const response = await fetch(`${RAG_API_URL}/ingest/file/async`, {
    method: "POST",
    body: formData,
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`Async upload failed: ${error}`)
  }

  return response.json()
}

/**
 * Poll the status of an async ingestion job.
 */
export async function getIngestionJob(jobId: string): Promise<AsyncIngestionJob> {
  const response = await fetch(`${RAG_API_URL}/ingest/jobs/${encodeURIComponent(jobId)}`)

  if (!response.ok) {
    throw new Error(`Failed to get job status: ${response.statusText}`)
  }

  return response.json()
}

/**
 * Poll an async ingestion job until it completes or fails.
 * Calls onProgress with each status update (progress 0.0–1.0).
 */
export async function waitForIngestionJob(
  jobId: string,
  onProgress?: (job: AsyncIngestionJob) => void,
  intervalMs = 1500,
  timeoutMs = 5 * 60 * 1000
): Promise<AsyncIngestionJob> {
  const deadline = Date.now() + timeoutMs

  while (Date.now() < deadline) {
    const job = await getIngestionJob(jobId)
    onProgress?.(job)

    if (job.status === "completed" || job.status === "failed") {
      return job
    }

    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }

  throw new Error(`Ingestion job ${jobId} timed out after ${timeoutMs / 1000}s`)
}
