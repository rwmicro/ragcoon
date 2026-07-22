import type { UserProfile } from "@/lib/user/types"
import { fetchClient } from "./fetch"
import { API_ROUTE_CREATE_GUEST, API_ROUTE_UPDATE_CHAT_MODEL } from "./routes"

/**
 * POST a JSON body to an internal API route and return the parsed response.
 * Throws an Error built from the response's `error` field (or status text) on
 * a non-2xx response. `fetchClient` already sets the JSON Content-Type and CSRF
 * header. Errors propagate to the caller, which is responsible for surfacing them.
 */
async function postJson<T = unknown>(
  route: string,
  body: unknown,
  errorLabel: string
): Promise<T> {
  const res = await fetchClient(route, {
    method: "POST",
    body: JSON.stringify(body),
  })
  const data = await res.json()
  if (!res.ok) {
    throw new Error(data?.error || `${errorLabel}: ${res.status} ${res.statusText}`)
  }
  return data
}

/**
 * Creates a guest user record on the server
 */
export async function createGuestUser(guestId: string) {
  return postJson(API_ROUTE_CREATE_GUEST, { userId: guestId }, "Failed to create guest user")
}

/**
 * Updates the model for an existing chat
 */
export async function updateChatModel(chatId: string, model: string) {
  return postJson(API_ROUTE_UPDATE_CHAT_MODEL, { chatId, model }, "Failed to update chat model")
}


export const getOrCreateGuestUserId = async (
  user: UserProfile | null
): Promise<string | null> => {
  // Always return 'local-user' for single-user local mode
  return 'local-user'
}

// --- RAG API ---

// Routed through the Next.js proxy (app/api/rag/[...path]) rather than hitting
// the Python backend directly from the browser.
const RAG_API_BASE = "/api/rag"

export interface RAGSource {
  filename: string
  chunkIndex: number
  pageNumber?: number
  content: string
  score: number
}

export interface QueryParams {
  query: string
  collection_id?: string
  conversation_history?: Array<{ role: string; content: string }>
  top_k?: number
  use_hybrid_search?: boolean
  use_reranking?: boolean
  use_multi_query?: boolean
  use_hyde?: boolean
  use_graph_rag?: boolean
  auto_route?: boolean
  // Retrieval knobs are defined by the backend and forwarded verbatim.
  [key: string]: unknown
}

export async function queryStream(
  params: QueryParams,
  onChunk: (text: string) => void,
  onSources: (sources: RAGSource[]) => void,
  onError: (error: Error) => void,
  signal?: AbortSignal
) {
  try {
    const response = await fetch(`${RAG_API_BASE}/query/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
      signal,
    })

    if (!response.ok) {
      throw new Error(`RAG API Error: ${response.status} ${response.statusText}`)
    }

    if (!response.body) return

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = "" // Buffer for incomplete lines
    // "No relevant documents" arrives as a status event with status:"error",
    // usually followed by a human-readable plain-text tail. Track both so the
    // user always gets the message exactly once: prefer the tail when it
    // comes, fall back to the event's message when it doesn't.
    let receivedContent = false
    let statusErrorMessage: string | null = null

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      const chunk = decoder.decode(value, { stream: true })
      buffer += chunk

      // Split by newlines, but keep the last incomplete line in the buffer
      const lines = buffer.split("\n")
      buffer = lines.pop() || "" // Keep last incomplete line in buffer

      for (const line of lines) {
        processLine(line)
      }
    }

    // The stream's last line often lacks a trailing newline — the live
    // backend's plain-text tail does — and would otherwise die in the buffer.
    processLine(buffer)

    function processLine(line: string) {
        // Skip empty lines
        if (!line.trim()) return

        if (line.startsWith("data: ")) {
          const data = line.slice(6)

          if (data === "[DONE]") return

          // Check for sources marker
          if (data.includes("<!-- RAG_SOURCES:")) {
            const sourcesMatch = data.match(/<!-- RAG_SOURCES:(.*?) -->/)
            if (sourcesMatch) {
              try {
                // The sources are base64 encoded in the marker
                const sourcesJson = atob(sourcesMatch[1])
                const sources = JSON.parse(sourcesJson)
                onSources(sources)
              } catch (e) {
                console.error("Failed to parse sources:", e)
              }
            }
          } else {
            // Regular text chunk
            // Clean up any potential source markers if they leak into text (defensive)
            const cleanText = data.replace(/<!-- RAG_SOURCES:.*? -->/g, "")
            if (!cleanText.trim()) {
              // Skip empty lines
              return
            }

            // Try to parse as JSON first
            try {
              const json = JSON.parse(data)

              // Status messages are progress noise, except the error status,
              // which carries the outcome ("No relevant documents found…").
              if (json.type === "status") {
                if (json.status === "error" && json.message) {
                  statusErrorMessage = json.message
                }
                return
              }

              // Handle content chunks
              // JSON parsing preserves newlines correctly (e.g., "hello\nworld" becomes a real newline)
              if (json.token) {
                receivedContent = true
                onChunk(json.token)  // Newlines preserved from backend JSON
              } else if (json.content) {
                receivedContent = true
                onChunk(json.content)  // Newlines preserved from backend JSON
              } else if (json.type === "content") {
                // Some backends send { type: "content", data: "..." }
                receivedContent = true
                onChunk(json.data || json.text || "")
              }
              // Ignore other JSON messages that don't have recognizable content
            } catch {
              // Not JSON, treat as raw text (this is the LLM response)
              receivedContent = true
              onChunk(cleanText)
            }
          }
        } else {
          // Line doesn't start with "data: " - this should be raw LLM output
          // In SSE format, all data should start with "data: ", but some backends
          // might send raw text for LLM chunks
          const cleanLine = line.replace(/<!-- RAG_SOURCES:.*? -->/g, "").trim()
          if (cleanLine) {
            receivedContent = true
            onChunk(cleanLine)
          }
        }
    }

    // Stream ended with no content: a legitimate outcome ("no relevant
    // documents"), not an error state. Show it as the answer.
    if (!receivedContent && statusErrorMessage) {
      onChunk(statusErrorMessage)
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      // Ignore abort errors
      return
    }
    onError(error instanceof Error ? error : new Error(String(error)))
  }
}
