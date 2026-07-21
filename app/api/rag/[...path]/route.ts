import { proxyToRagBackend } from "@/lib/rag-proxy"
import { NextRequest } from "next/server"

// Never statically optimize: every call is a live passthrough.
export const dynamic = "force-dynamic"

function handler(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return context.params.then(({ path }) => proxyToRagBackend(request, path))
}

export const GET = handler
export const POST = handler
export const PUT = handler
export const PATCH = handler
export const DELETE = handler
export const HEAD = handler
