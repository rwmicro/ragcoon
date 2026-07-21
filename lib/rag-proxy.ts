import { logger } from "@/lib/logger"
import { getRagApiUrl } from "@/lib/server-config"
import { NextRequest, NextResponse } from "next/server"

/**
 * Passthrough proxy to the Python RAG backend.
 *
 * The browser must not talk to the backend directly: its address is only known
 * to the server (inside Docker it sits behind the host gateway), and exposing
 * it would put an internal service on the public network. Every browser-side
 * RAG call therefore goes through here, and `lib/api/rag.ts` targets
 * `/api/rag/...` instead of an absolute URL.
 *
 * Paths and payloads are forwarded verbatim, so this stays in sync with the
 * backend without a per-endpoint wrapper. Request and response bodies are
 * streamed rather than buffered, which keeps SSE (`/query/stream`) live and
 * lets large uploads through without holding them in memory.
 */

// Set per-connection by the runtime; forwarding them corrupts the new request.
const STRIPPED_REQUEST_HEADERS = new Set([
  "connection",
  "content-length",
  "host",
  "transfer-encoding",
])

// Re-derived by the runtime when it writes the response.
const STRIPPED_RESPONSE_HEADERS = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "transfer-encoding",
])

export async function proxyToRagBackend(
  request: NextRequest,
  path: string[] = []
): Promise<NextResponse> {
  // Re-encode: Next hands back decoded segments, and collection names or
  // filenames routinely contain spaces and other reserved characters.
  const suffix = path.map(encodeURIComponent).join("/")
  const target = `${getRagApiUrl()}/${suffix}${request.nextUrl.search}`

  const headers = new Headers()
  request.headers.forEach((value, key) => {
    if (!STRIPPED_REQUEST_HEADERS.has(key.toLowerCase())) {
      headers.set(key, value)
    }
  })

  const hasBody = request.method !== "GET" && request.method !== "HEAD"

  try {
    const response = await fetch(target, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      // Required by undici to stream a request body instead of buffering it.
      ...(hasBody ? { duplex: "half" } : {}),
      redirect: "manual",
      signal: request.signal,
    })

    const responseHeaders = new Headers()
    response.headers.forEach((value, key) => {
      if (!STRIPPED_RESPONSE_HEADERS.has(key.toLowerCase())) {
        responseHeaders.set(key, value)
      }
    })

    return new NextResponse(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    })
  } catch (error) {
    // The client went away (navigated off, cancelled a stream) — not an error.
    if (request.signal.aborted) {
      return new NextResponse(null, { status: 499 })
    }

    logger.error(
      { err: error, path: suffix, method: request.method },
      "[RAG proxy] backend unreachable"
    )
    return NextResponse.json(
      {
        error: "RAG backend unreachable",
        details: error instanceof Error ? error.message : "Unknown error",
        // The browser cannot know this address — only the server resolves it —
        // so report it back for the "backend unavailable" screens.
        backendUrl: getRagApiUrl(),
      },
      { status: 502 }
    )
  }
}
