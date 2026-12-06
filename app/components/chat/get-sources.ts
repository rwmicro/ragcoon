import type { MessagePart, SourcePart } from "@/app/types/message"
import type { WebSource } from "./web-source-bubbles"

/** Narrow a tool result to the small structural surface this file reads. */
function toolResult(result: unknown): Record<string, unknown> | null {
  return result && typeof result === "object" && !Array.isArray(result)
    ? (result as Record<string, unknown>)
    : null
}

export function getWebSources(parts: MessagePart[] | undefined): WebSource[] {
  const sources: WebSource[] = []

  parts?.forEach((part) => {
    if (part.type !== "tool-invocation" || part.toolInvocation.state !== "result") return

    const { toolName, result } = part.toolInvocation

    if (toolName === "web_search") {
      const results = toolResult(result)?.results
      if (Array.isArray(results)) {
        results.forEach((r: { url?: string; title?: string }) => {
          if (r?.url) sources.push({ url: r.url, title: r.title || r.url })
        })
      }
    }

    if (toolName === "read_page") {
      const page = toolResult(result)
      if (page?.url) {
        sources.push({
          url: page.url as string,
          title: (page.title as string) || (page.url as string),
        })
      }
    }
  })

  return sources
}

export function getSources(
  parts: MessagePart[] | undefined
): SourcePart["source"][] {
  const collected: unknown[] = []

  for (const part of parts ?? []) {
    if (part.type === "source") {
      collected.push(part.source)
      continue
    }

    if (part.type !== "tool-invocation" || part.toolInvocation.state !== "result") {
      continue
    }

    const { toolName, result } = part.toolInvocation

    if (toolName === "summarizeSources") {
      const summarized = toolResult(result)?.result
      if (Array.isArray(summarized)) {
        for (const item of summarized as Array<{ citations?: unknown[] }>) {
          if (Array.isArray(item.citations)) collected.push(...item.citations)
        }
      }
      continue
    }

    if (Array.isArray(result)) collected.push(...result.flat())
    else collected.push(result)
  }

  return collected.filter((source): source is SourcePart["source"] => {
    if (!source || typeof source !== "object") return false
    const url = (source as { url?: unknown }).url
    return typeof url === "string" && url !== ""
  })
}
