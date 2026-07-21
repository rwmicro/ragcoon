/**
 * Minimal structural view of an AI SDK message content part.
 *
 * The SDK's own union is wide, provider-dependent and changes between minor
 * versions. Everything here only ever reads `type` (to filter out tool results
 * the SDK validator rejects) and `text` (to flatten content to a string), so
 * this captures exactly that surface instead of restating the full union — and
 * without falling back to `any`.
 */
export type MessageContentPart = {
  type?: string
  text?: string
}

/** Message content as it arrives: either a plain string or a list of parts. */
export type MessageContent = string | Array<string | MessageContentPart>

/**
 * Flatten message content to plain text, ignoring non-text parts.
 */
export function extractMessageText(content: MessageContent): string {
  if (typeof content === "string") return content
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === "string" ? part : part.text || ""))
      .join("")
  }
  return ""
}
