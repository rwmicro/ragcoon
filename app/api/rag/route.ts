import { proxyToRagBackend } from "@/lib/rag-proxy"
import { requireLocalRequest } from "@/lib/local-only"
import { NextRequest } from "next/server"

/**
 * Proxies the backend root (`GET /`), which serves its health payload. The
 * catch-all sibling cannot match this: it requires at least one path segment.
 */

function handler(request: NextRequest) {
  const denied = requireLocalRequest(request)
  if (denied) return denied

  return proxyToRagBackend(request)
}

export const GET = handler
export const HEAD = handler
