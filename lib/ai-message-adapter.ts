import { encodeBase64Utf8 } from "@/lib/base64"
import type { Message, MessagePart, ToolInvocation } from "@/app/types/message"
import type { UIMessage } from "ai"

/**
 * Translation layer between the AI SDK's parts-based `UIMessage` and the app's
 * flatter `Message`.
 *
 * Keeping the conversion in one place means the rest of the app (database,
 * export, rendering, editing) never has to know which AI SDK version produced
 * a message, and that only these two functions need revisiting on the next
 * upstream breaking change.
 */

type UIToolPart = {
  type: string
  toolCallId?: string
  toolName?: string
  state?: string
  input?: unknown
  output?: unknown
  errorText?: string
  approval?: { id: string; approved?: boolean; reason?: string }
}

function toToolInvocation(part: UIToolPart): ToolInvocation | null {
  if (!part.toolCallId) return null

  const toolName = part.type === "dynamic-tool"
    ? (part.toolName ?? "unknown_tool")
    : part.type.replace(/^tool-/, "")

  const args =
    part.input && typeof part.input === "object"
      ? (part.input as Record<string, unknown>)
      : undefined

  switch (part.state) {
    case "approval-requested":
      return {
        state: "approval-requested",
        toolCallId: part.toolCallId,
        toolName,
        args,
        approval: part.approval ? { id: part.approval.id } : undefined,
      }
    case "input-streaming":
      return {
        state: "partial-call",
        toolCallId: part.toolCallId,
        toolName,
        args,
      }
    case "output-available":
      return {
        state: "result",
        toolCallId: part.toolCallId,
        toolName,
        args,
        result: part.output,
      }
    case "output-error":
      return {
        state: "result",
        toolCallId: part.toolCallId,
        toolName,
        args,
        result: {
          content: [{ type: "text", text: part.errorText ?? "Tool call failed" }],
        },
      }
    case "output-denied":
      return {
        state: "result",
        toolCallId: part.toolCallId,
        toolName,
        args,
        result: {
          content: [{ type: "text", text: "Tool call denied" }],
        },
      }
    default:
      // "input-available" and anything unrecognised render as "running".
      return {
        state: "call",
        toolCallId: part.toolCallId,
        toolName,
        args,
      }
  }
}

type AnyUIPart = { type: string; [key: string]: unknown }

function isRagSourcesPart(
  part: AnyUIPart
): part is AnyUIPart & { data: { sources?: unknown[] } } {
  return (
    part.type === "data-rag_sources" &&
    typeof part.data === "object" &&
    part.data !== null
  )
}

/**
 * Flatten a streamed `UIMessage` into the app's `Message`.
 */
export function uiMessageToMessage(message: UIMessage): Message {
  const parts: MessagePart[] = []
  const attachments = []
  let text = ""
  let reasoning = ""

  for (const rawPart of message.parts as AnyUIPart[]) {
    switch (rawPart.type) {
      case "text":
        text += (rawPart.text as string) ?? ""
        break
      case "reasoning":
        reasoning += (rawPart.text as string) ?? ""
        break
      case "source-url":
        parts.push({
          type: "source",
          source: {
            id: rawPart.sourceId as string,
            url: rawPart.url as string,
            title: rawPart.title as string | undefined,
          },
        })
        break
      case "source-document":
        parts.push({
          type: "source",
          source: {
            id: rawPart.sourceId as string,
            url: "",
            title: rawPart.title as string,
            filename: rawPart.filename as string | undefined,
            mediaType: rawPart.mediaType as string | undefined,
          },
        })
        break
      default:
        if (rawPart.type === "dynamic-tool" || rawPart.type.startsWith("tool-")) {
          const toolInvocation = toToolInvocation(rawPart as UIToolPart)
          if (toolInvocation) {
            parts.push({ type: "tool-invocation", toolInvocation })
          }
        } else if (isRagSourcesPart(rawPart)) {
          // RAG source payloads ride along as a custom data part; the UI already
          // knows how to render the `__rag_sources__` attachment form.
          const sources = rawPart.data.sources ?? []
          if (sources.length > 0) {
            attachments.push({
              name: "__rag_sources__",
              contentType: "application/json",
              url: `data:application/json;base64,${encodeBase64Utf8(
                JSON.stringify(sources)
              )}`,
            })
          }
        }
      // File parts are dropped: attachments are kept outside the SDK message
      // (see the attachments map in `use-chat-core`).
    }
  }

  if (reasoning) {
    parts.push({ type: "reasoning", reasoning })
  }

  return {
    id: message.id,
    role: message.role,
    content: text,
    ...(reasoning ? { reasoning } : {}),
    parts,
    ...(attachments.length > 0
      ? { experimental_attachments: attachments }
      : {}),
  }
}

/**
 * Reduce an app `Message` back to the SDK shape. Only the text survives: the
 * model never needs the reasoning/tool/source decoration, and re-sending tool
 * parts would force the model to "answer" calls that already completed.
 */
export function messageToUIMessage(message: Message): UIMessage {
  return {
    id: message.id,
    role: message.role === "system" ? "system" : message.role,
    parts: message.content ? [{ type: "text", text: message.content }] : [],
  }
}

/** Flat text of a `UIMessage`, used by the server route. */
export function uiMessageText(message: UIMessage): string {
  return message.parts
    .filter((part): part is { type: "text"; text: string } => part.type === "text")
    .map((part) => part.text)
    .join("")
}
