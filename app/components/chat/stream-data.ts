import type { JSONValue } from "ai"

/**
 * The chat route interleaves tagged payloads into the AI SDK data stream
 * alongside the model's tokens. The SDK types that stream as plain JSON, so
 * consumers narrow it here rather than casting.
 */
export type RagSourcesStreamItem = {
  type: "rag_sources"
  sources: JSONValue
}

export function isRagSourcesItem(
  item: JSONValue
): item is RagSourcesStreamItem {
  return (
    typeof item === "object" &&
    item !== null &&
    !Array.isArray(item) &&
    (item as Record<string, JSONValue>).type === "rag_sources" &&
    "sources" in item
  )
}
