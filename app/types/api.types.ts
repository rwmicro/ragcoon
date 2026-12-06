import type { Json } from "@/app/types/database.types"
import type { Attachment } from "@/lib/file-handling"
import type { Message } from "@/app/types/message"

export type { Message }

export type DatabaseClientType = null

/**
 * Loose structural view of a stored content part. The database may hold rows
 * written by older versions of the app, so this stays permissive on purpose —
 * it is only used when flattening legacy content back to text.
 */
export interface ContentPart {
  type: string
  text?: string
  toolCallId?: string
  toolName?: string
  args?: Json
  result?: Json
  toolInvocation?: {
    state: string
    step: number
    toolCallId: string
    toolName: string
    args?: Json
    result?: Json
  }
  reasoning?: string
  details?: Json[]
}

export interface ChatApiParams {
  userId: string
  model: string
  isAuthenticated: boolean
}

export interface LogUserMessageParams {
  validation: DatabaseClientType
  userId: string
  chatId: string
  id: string
  content: string
  attachments?: Attachment[]
  model: string
  isAuthenticated: boolean
  message_group_id?: string
}

export interface StoreAssistantMessageParams {
  validation: DatabaseClientType
  chatId: string
  messages: Message[]
  message_group_id?: string
  model?: string
}

export interface ApiErrorResponse {
  error: string
  details?: string
}

export interface ApiSuccessResponse<T = unknown> {
  success: true
  data?: T
}

export type ApiResponse<T = unknown> = ApiSuccessResponse<T> | ApiErrorResponse
