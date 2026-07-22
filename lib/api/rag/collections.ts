/** RAG API client — collection and document management. */

import { RAG_API_URL } from "./client"

/**
 * File metadata within a collection
 */
export interface FileMetadata {
  size: number
  chunks: number
  uploaded_at: string
}

/**
 * List all RAG collections
 */
export interface RAGCollection {
  id: string
  title: string
  llm_model: string
  embedding_model: string
  file_count: number
  chunk_count: number
  created_at: string
  files: string[]
  file_metadata?: Record<string, FileMetadata>  // filename -> metadata
  /**
   * Filenames whose full content is injected into every query of this
   * collection, bypassing retrieval. Absent on collections created before the
   * feature existed — always read through `?? []`.
   */
  pinned_files?: string[]
}

export async function listCollections(): Promise<{ collections: RAGCollection[]; total: number }> {
  const response = await fetch(`${RAG_API_URL}/collections`)

  if (!response.ok) {
    throw new Error(`Failed to list collections: ${response.statusText}`)
  }

  return response.json()
}

/**
 * Get a specific RAG collection
 */
export async function getCollection(collectionId: string): Promise<RAGCollection> {
  const response = await fetch(`${RAG_API_URL}/collections/${collectionId}`)

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`Failed to get collection: ${error}`)
  }

  return response.json()
}

/**
 * Update a RAG collection's configuration
 */
export interface UpdateCollectionRequest {
  title?: string
  llmModel?: string
  embeddingModel?: string
}

export async function updateCollection(
  collectionId: string,
  request: UpdateCollectionRequest
): Promise<{ success: boolean; message: string; collection: RAGCollection }> {
  const params = new URLSearchParams()
  if (request.title) {
    params.append("title", request.title)
  }
  if (request.llmModel) {
    params.append("llm_model", request.llmModel)
  }
  if (request.embeddingModel) {
    params.append("embedding_model", request.embeddingModel)
  }

  const response = await fetch(`${RAG_API_URL}/collections/${collectionId}?${params}`, {
    method: "PATCH",
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`Failed to update collection: ${error}`)
  }

  return response.json()
}

/**
 * Rename a RAG collection
 */
export async function renameCollection(collectionId: string, newTitle: string): Promise<{ success: boolean; message: string; collection: RAGCollection }> {
  return updateCollection(collectionId, { title: newTitle })
}

/**
 * Delete a RAG collection
 */
export async function deleteCollection(collectionId: string): Promise<{ success: boolean; message: string }> {
  const response = await fetch(`${RAG_API_URL}/collections/${collectionId}`, {
    method: "DELETE",
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`Failed to delete collection: ${error}`)
  }

  return response.json()
}

/**
 * Delete a document from a collection
 */
export class DocumentDeleteConflictError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "DocumentDeleteConflictError"
  }
}

export async function deleteDocument(collectionId: string, filename: string): Promise<{ success: boolean; message: string }> {
  const response = await fetch(`${RAG_API_URL}/collections/${collectionId}/documents/${encodeURIComponent(filename)}`, {
    method: "DELETE",
  })

  // 409: the index cannot be rebuilt without loss (embeddings file missing or
  // out of sync). Nothing was deleted server-side, and the detail carries an
  // actionable message ("re-ingest this collection") that the UI must show
  // verbatim rather than a generic failure toast.
  if (response.status === 409) {
    const body = await response.json().catch(() => null)
    throw new DocumentDeleteConflictError(
      body?.detail || "The index cannot be rebuilt safely — re-ingest this collection."
    )
  }

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`Failed to delete document: ${error}`)
  }

  return response.json()
}

// ─── Document pinning ────────────────────────────────────────────────────────

export interface PinResponse {
  success: boolean
  collection_id: string
  filename: string
  pinned: boolean
  /** Authoritative post-operation state — use it to update local state. */
  pinned_files: string[]
}

async function setDocumentPin(
  collectionId: string,
  filename: string,
  pinned: boolean
): Promise<PinResponse> {
  const response = await fetch(
    `${RAG_API_URL}/collections/${collectionId}/documents/${encodeURIComponent(filename)}/pin`,
    { method: pinned ? "POST" : "DELETE" }
  )

  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(
      body?.detail ||
        `Failed to ${pinned ? "pin" : "unpin"} document: ${response.statusText}`
    )
  }

  return response.json()
}

/**
 * Pin a document: its full content (server-capped around 2000 tokens) is
 * injected into every query of the collection, bypassing retrieval.
 */
export const pinDocument = (collectionId: string, filename: string) =>
  setDocumentPin(collectionId, filename, true)

/** Unpin a document. Deleting a document also unpins it server-side. */
export const unpinDocument = (collectionId: string, filename: string) =>
  setDocumentPin(collectionId, filename, false)

/**
 * Get list of URLs in a collection
 */
export async function listUrls(collectionId: string): Promise<string[]> {
  const response = await fetch(`${RAG_API_URL}/collections/${collectionId}/urls`)

  if (!response.ok) {
    throw new Error(`Failed to list URLs: ${response.statusText}`)
  }

  return response.json()
}
