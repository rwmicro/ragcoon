/**
 * Pure helpers extracted from `use-chat-core`.
 *
 * That hook mixes React state, refs and effects with a fair amount of plain
 * data-shuffling. The data-shuffling is what benefits from tests, so it lives
 * here where it can be exercised without mounting a chat.
 */

/**
 * Drop `experimental_attachments` before handing messages to the AI SDK.
 *
 * The SDK turns those into `tool_result` parts, which its own validator then
 * rejects; the UI keeps the attachments separately (see the attachments map).
 */
export function stripAttachments<T extends { id: string }>(
  messages: T[]
): Omit<T, "experimental_attachments">[] {
  return messages.map((msg) => {
    const rest = { ...msg } as T & { experimental_attachments?: unknown }
    delete rest.experimental_attachments
    return rest
  })
}

/**
 * Insert into a Map while capping its size, evicting the oldest entry first.
 *
 * The attachments map is keyed by message id and would otherwise grow for the
 * lifetime of the page — a slow leak on long conversations.
 */
export function setBounded<K, V>(
  map: Map<K, V>,
  key: K,
  value: V,
  maxSize: number
): Map<K, V> {
  if (!map.has(key) && map.size >= maxSize) {
    const oldest = map.keys().next()
    if (!oldest.done) {
      map.delete(oldest.value)
    }
  }
  map.set(key, value)
  return map
}

/**
 * Turn a chat error into something worth showing a user.
 *
 * The SDK surfaces bare transport failures as "fetch failed" / "An error
 * occurred", which tell the reader nothing actionable.
 */
export function normalizeChatErrorMessage(error: Error): string {
  const message = error.message?.trim()

  if (!message || message === "An error occurred" || message === "fetch failed") {
    return "Something went wrong. Please try again."
  }

  return message
}
