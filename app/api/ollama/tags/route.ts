import { requireLocalRequest } from "@/lib/local-only"
import { getOllamaBaseUrl } from "@/lib/server-config"
import { logger } from "@/lib/logger"
import { NextRequest, NextResponse } from "next/server"

// Runtime env lookup: the Ollama address is only known to the server (in Docker
// it is not `localhost`), and `NEXT_PUBLIC_*` would be frozen at build time.
/**
 * Server-side proxy for Ollama's `/api/tags`.
 *
 * The dashboard's "test connection" button used to fetch
 * `http://localhost:11434` from the browser, which cannot work when the app
 * runs in a container or on another host. Going through the Next.js server
 * means one address to configure (OLLAMA_BASE_URL) for every client.
 */
export async function GET(req: NextRequest) {
  const denied = requireLocalRequest(req)
  if (denied) return denied

  const url = `${getOllamaBaseUrl()}/api/tags`

  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    })
    const body = await response.text()

    return new NextResponse(body, {
      status: response.status,
      headers: {
        "content-type":
          response.headers.get("content-type") ?? "application/json",
      },
    })
  } catch (error) {
    logger.warn({ err: error }, "[Ollama proxy] /api/tags unreachable")
    return NextResponse.json(
      {
        error: "Ollama unreachable",
        details: error instanceof Error ? error.message : "Unknown error",
        backendUrl: getOllamaBaseUrl(),
      },
      { status: 502 }
    )
  }
}
