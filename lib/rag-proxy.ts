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
  // Browser credentials/identity have no business reaching the Python backend.
  "cookie",
  "authorization",
  "origin",
  "referer",
  "sec-fetch-site",
  "sec-fetch-mode",
  "sec-fetch-dest",
])

// Re-derived by the runtime when it writes the response.
const STRIPPED_RESPONSE_HEADERS = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "transfer-encoding",
  "set-cookie",
])

/** Give up if the backend has not started responding after this long. */
const HEADERS_TIMEOUT_MS = Number(process.env.RAG_PROXY_HEADERS_TIMEOUT_MS ?? 30_000)

function isSafeSegment(segment: string): boolean {
  return (
    segment.length > 0 &&
    segment !== "." &&
    segment !== ".." &&
    !segment.includes("/") &&
    !segment.includes("\\") &&
    !segment.includes("\0")
  )
}

async function fetchUpstream(
  target: string,
  init: RequestInit,
  controller: AbortController
): Promise<Response> {
  // Only idempotent requests are retried: replaying an upload or a query would
  // duplicate work (and messages) on the backend.
  const method = (init.method ?? "GET").toUpperCase()
  const canRetry = method === "GET" || method === "HEAD"
  const attempts = canRetry ? 2 : 1

  let lastError: unknown
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await fetch(target, { ...init, signal: controller.signal })
    } catch (error) {
      lastError = error
      if (controller.signal.aborted || attempt === attempts - 1) throw error
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
  }

  throw lastError
}

export async function proxyToRagBackend(
  request: NextRequest,
  path: string[] = []
): Promise<NextResponse> {
  // `path` is already URL-decoded by Next. Reject traversal segments instead of
  // forwarding them: `encodeURIComponent("..")` is `".."`, so they would reach
  // the backend verbatim and let a caller walk outside the intended routes.
  if (path.some((segment) => !isSafeSegment(segment))) {
    return NextResponse.json({ error: "Invalid RAG path" }, { status: 400 })
  }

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

  // Abort when the client goes away, and bound the time spent waiting for
  // response headers without cutting long SSE streams short.
  const controller = new AbortController()
  const onClientAbort = () => controller.abort()
  request.signal.addEventListener("abort", onClientAbort)
  const headersTimeout = setTimeout(() => controller.abort(), HEADERS_TIMEOUT_MS)

  try {
    const response = await fetchUpstream(
      target,
      {
        method: request.method,
        headers,
        body: hasBody ? request.body : undefined,
        // Required by undici to stream a request body instead of buffering it.
        ...(hasBody ? { duplex: "half" } : {}),
        redirect: "manual",
      },
      controller
    )

    // Headers are in: the rest of the body may legitimately take minutes.
    clearTimeout(headersTimeout)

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
    clearTimeout(headersTimeout)

    // The client went away (navigated off, cancelled a stream) — not an error.
    if (request.signal.aborted) {
      return new NextResponse(null, { status: 499 })
    }

    const timedOut = controller.signal.aborted
    logger.error(
      { err: error, path: suffix, method: request.method, timedOut },
      "[RAG proxy] backend unreachable"
    )
    return NextResponse.json(
      {
        error: timedOut
          ? "RAG backend did not respond in time"
          : "RAG backend unreachable",
        details: error instanceof Error ? error.message : "Unknown error",
        // The browser cannot know this address — only the server resolves it —
        // so report it back for the "backend unavailable" screens.
        backendUrl: getRagApiUrl(),
      },
      { status: 502 }
    )
  } finally {
    request.signal.removeEventListener("abort", onClientAbort)
  }
}
