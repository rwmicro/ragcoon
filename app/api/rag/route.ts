import { proxyToRagBackend } from "@/lib/rag-proxy"
import { NextRequest } from "next/server"

/**
 * Proxies the backend root (`GET /`), which serves its health payload. The
 * catch-all sibling cannot match this: it requires at least one path segment.
 */

export const dynamic = "force-dynamic"

function handler(request: NextRequest) {
  return proxyToRagBackend(request)
}

export const GET = handler
export const HEAD = handler
