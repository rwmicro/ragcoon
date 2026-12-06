import { proxyToRagBackend } from "@/lib/rag-proxy"
import { requireLocalRequest } from "@/lib/local-only"
import { NextRequest } from "next/server"

// Never statically optimize: every call is a live passthrough.
function handler(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const denied = requireLocalRequest(request)
  if (denied) return Promise.resolve(denied)

  return context.params.then(({ path }) => proxyToRagBackend(request, path))
}

export const GET = handler
export const POST = handler
export const PUT = handler
export const PATCH = handler
export const DELETE = handler
export const HEAD = handler
