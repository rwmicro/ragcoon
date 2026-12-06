import { NextResponse } from "next/server"

/**
 * Ragcoon is a single-user, local-first app: its API exposes chat history,
 * MCP server management (including arbitrary stdio commands) and the RAG
 * backend proxy. None of that is authenticated.
 *
 * The app is not meant to be reachable from another machine, so rather than
 * bolting on an auth system, refuse requests that did not originate from the
 * loopback interface. This also blocks DNS-rebinding: a malicious page can
 * make the browser resolve its own domain to 127.0.0.1, but the `Host` header
 * then carries the attacker's domain, not `localhost`.
 *
 * Set `ALLOW_REMOTE_ACCESS=true` to opt out deliberately (e.g. testing from a
 * phone on the same LAN).
 */
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "0.0.0.0"])

function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase()
  return LOOPBACK_HOSTS.has(normalized) || normalized.endsWith(".localhost")
}

function hostnameOf(value: string | null): string | null {
  if (!value) return null
  try {
    // `Origin` is a full URL; `Host` is a bare authority.
    if (value.includes("://")) return new URL(value).hostname
  } catch {
    return null
  }
  // Bare authority: `localhost:3000`, `127.0.0.1`, or `[::1]:3000`.
  if (value.startsWith("[")) {
    const end = value.indexOf("]")
    return end === -1 ? null : value.slice(0, end + 1)
  }
  return value.split(":")[0]
}

export function isTrustedLocalRequest(req: Request): boolean {
  if (process.env.ALLOW_REMOTE_ACCESS === "true") return true

  // Read the `Host` header explicitly: `req.url` is normalised by the server
  // and would keep reporting localhost even during a DNS-rebinding attack,
  // whereas the header carries the attacker's domain.
  let requestHost = hostnameOf(req.headers.get("host"))
  if (!requestHost) {
    try {
      requestHost = new URL(req.url).hostname
    } catch {
      requestHost = null
    }
  }

  if (!requestHost || !isLoopbackHostname(requestHost)) return false

  // A browser request carries an Origin; a cross-site page must not be able
  // to drive the local API even though it resolved to 127.0.0.1.
  const origin = req.headers.get("origin")
  if (origin) {
    const originHost = hostnameOf(origin)
    if (!originHost || !isLoopbackHostname(originHost)) return false
  }

  return true
}

/**
 * Returns a 403 response when the request is not local, or `null` when it is
 * safe to continue. Use as:
 *
 *     const denied = requireLocalRequest(req)
 *     if (denied) return denied
 */
export function requireLocalRequest(req: Request): NextResponse | null {
  if (isTrustedLocalRequest(req)) return null

  return NextResponse.json(
    {
      error:
        "This API is local-only. Access it via localhost, or set ALLOW_REMOTE_ACCESS=true to override.",
    },
    { status: 403 }
  )
}
