/**
 * UTF-8 safe base64 helpers.
 *
 * `btoa()` only accepts Latin-1: it throws `InvalidCharacterError` as soon as
 * the string contains an emoji or CJK text. RAG sources routinely do, so the
 * JSON payload must be encoded as UTF-8 bytes first.
 */

export function encodeBase64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ""
  // Chunked to avoid blowing the argument limit on very large sources.
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(binary)
}

export function decodeBase64Utf8(encoded: string): string {
  const binary = atob(encoded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new TextDecoder().decode(bytes)
}
