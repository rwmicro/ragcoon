/**
 * Coerce a user-supplied base URL into something `fetch` accepts.
 *
 * Accepts values missing a scheme (`host.docker.internal:8001`), which is an
 * easy mistake to make in an env file and otherwise fails at call time with an
 * opaque "Failed to parse URL". Trailing slashes are stripped so callers can
 * append `/path` unconditionally.
 */
export function normalizeBaseUrl(
  value: string | undefined | null,
  fallback: string
): string {
  const raw = value?.trim()
  if (!raw) return fallback

  const withScheme = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`
  return withScheme.replace(/\/+$/, "")
}
