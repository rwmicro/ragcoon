import type { Attachment } from "@/lib/file-handling"

/**
 * The app's own message model.
 *
 * AI SDK 5+ models UI messages as `{ id, role, parts }` and no longer exposes
 * a flat `content` string. The database, the export helpers and most of the
 * rendering code here are still built around "a role, a string and some
 * attachments", so instead of rewriting every consumer we convert at the
 * boundary (see `lib/ai-message-adapter.ts`) and keep this shape internally.
 *
 * `parts` carries the structured bits the UI needs (reasoning, tool calls,
 * sources); `content` stays the flattened text, which is what gets persisted
 * and copied to the clipboard.
 */

export type ChatRole = "user" | "assistant" | "system"

export type ToolInvocationState =
  | "partial-call"
  | "call"
  | "approval-requested"
  | "result"

export type ToolApproval = {
  /** Id to pass to `addToolApprovalResponse`. */
  id: string
  /** Present once the user answered. */
  approved?: boolean
  reason?: string
}

export type ToolInvocation = {
  state: ToolInvocationState
  step?: number
  toolCallId: string
  toolName: string
  args?: Record<string, unknown>
  result?: unknown
  approval?: ToolApproval
}

export type TextPart = {
  type: "text"
  text: string
}

export type ReasoningPart = {
  type: "reasoning"
  reasoning: string
  details?: unknown[]
}

export type ToolInvocationUIPart = {
  type: "tool-invocation"
  toolInvocation: ToolInvocation
}

/** A web/search source attached to an answer (rendered by `SourcesList`). */
export type SourcePart = {
  type: "source"
  source: {
    id?: string
    /** Always present: sources without a link (documents) use an empty string. */
    url: string
    title?: string
    [key: string]: unknown
  }
}

export type MessagePart =
  | TextPart
  | ReasoningPart
  | ToolInvocationUIPart
  | SourcePart

export type Message = {
  id: string
  role: ChatRole
  content: string
  reasoning?: string
  parts?: MessagePart[]
  experimental_attachments?: Attachment[]
  createdAt?: Date
}
