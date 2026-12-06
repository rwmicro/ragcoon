import { connection } from 'next/server'
import { logger } from '@/lib/logger'
import { getOllamaBaseUrl } from '@/lib/server-config'
import type { OllamaListResponse } from '@/lib/models/data/ollama'

// Get Ollama base URL from environment or use default
const getOllamaBaseURL = () => {
  return (
    getOllamaBaseUrl()
  )
}

export async function GET() {
  // Always hit Ollama at request time (never prerender a build-time snapshot).
  await connection()

  try {
    const baseURL = getOllamaBaseURL()
    const response = await fetch(`${baseURL}/api/tags`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    })

    if (!response.ok) {
      logger.warn({ baseURL }, "Ollama not available or no models found")
      return Response.json({ models: [] }, { status: 200 })
    }

    const data = (await response.json()) as OllamaListResponse
    const models = data.models?.map((model) => ({
      name: model.name,
      size: model.size,
      modified_at: model.modified_at,
      family: model.details?.family || 'unknown'
    })) || []

    return Response.json({ models }, { status: 200 })
  } catch (error) {
    logger.warn({ err: error }, "failed to fetch Ollama models")
    return Response.json({ models: [] }, { status: 200 })
  }
}