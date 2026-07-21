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
export async function deleteDocument(collectionId: string, filename: string): Promise<{ success: boolean; message: string }> {
  const response = await fetch(`${RAG_API_URL}/collections/${collectionId}/documents/${encodeURIComponent(filename)}`, {
    method: "DELETE",
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`Failed to delete document: ${error}`)
  }

  return response.json()
}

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
