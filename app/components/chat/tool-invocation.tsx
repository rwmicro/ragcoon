"use client"

import { cn } from "@/lib/utils"
import type { ToolInvocationUIPart } from "@/app/types/message"
import { Button } from "@/components/ui/button"
import {
  CaretDown,
  CheckCircle,
  Code,
  FileText,
  Link,
  Nut,
  PencilSimple,
  ShieldCheck,
  Spinner,
  Terminal,
  Wrench,
  XCircle,
} from "@phosphor-icons/react"
import { AnimatePresence, motion } from "framer-motion"
import { useMemo, useState } from "react"
import { WebSearchAnimation } from "./web-search-animation"

interface ToolInvocationProps {
  toolInvocations: ToolInvocationUIPart[]
  className?: string
  defaultOpen?: boolean
  /** Called when the user allows/denies a tool marked `user-approval`. */
  onApproval?: (approvalId: string, approved: boolean) => void
}

const TOOL_ICONS: Record<string, typeof Wrench> = {
  read_file: FileText,
  edit_file: PencilSimple,
  shell: Terminal,
  web_search: Code,
  read_page: FileText,
}

const TRANSITION = {
  type: "spring" as const,
  duration: 0.2,
  bounce: 0,
}

export function ToolInvocation({
  toolInvocations,
  defaultOpen = false,
  onApproval,
}: ToolInvocationProps) {
  const [isExpanded, setIsExpanded] = useState(defaultOpen)

  const toolInvocationsData = Array.isArray(toolInvocations)
    ? toolInvocations
    : [toolInvocations]

  // Group tool invocations by toolCallId
  const groupedTools = toolInvocationsData.reduce(
    (acc, item) => {
      const { toolCallId } = item.toolInvocation
      if (!acc[toolCallId]) {
        acc[toolCallId] = []
      }
      acc[toolCallId].push(item)
      return acc
    },
    {} as Record<string, ToolInvocationUIPart[]>
  )

  const uniqueToolIds = Object.keys(groupedTools)
  const isSingleTool = uniqueToolIds.length === 1
  // Never hide a pending approval behind the collapsed "Tools executed" list.
  const hasPendingApproval = toolInvocationsData.some(
    (item) => item.toolInvocation.state === "approval-requested"
  )

  if (isSingleTool) {
    return (
      <SingleToolView
        toolInvocations={toolInvocationsData}
        defaultOpen={defaultOpen}
        className="mb-10"
        onApproval={onApproval}
      />
    )
  }

  return (
    <div className="mb-10">
      <div className="border-border flex flex-col gap-0 overflow-hidden rounded-md border">
        <button
          onClick={(e) => {
            e.preventDefault()
            setIsExpanded(!isExpanded)
          }}
          type="button"
          className="hover:bg-accent flex w-full flex-row items-center rounded-t-md px-3 py-2 transition-colors"
        >
          <div className="flex flex-1 flex-row items-center gap-2 text-left text-base">
            <Nut className="text-muted-foreground size-4" />
            <span className="text-sm">Tools executed</span>
            <div className="bg-secondary text-secondary-foreground rounded-full px-1.5 py-0.5 font-mono text-xs">
              {uniqueToolIds.length}
            </div>
          </div>
          <CaretDown
            className={cn(
              "h-4 w-4 transition-transform",
              isExpanded ? "rotate-180 transform" : ""
            )}
          />
        </button>

        <AnimatePresence initial={false}>
          {(isExpanded || hasPendingApproval) && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={TRANSITION}
              className="overflow-hidden"
            >
              <div className="px-3 pt-3 pb-3">
                <div className="space-y-2">
                  {uniqueToolIds.map((toolId) => {
                    const toolInvocationsForId = groupedTools[toolId]

                    if (!toolInvocationsForId?.length) return null

                    return (
                      <div
                        key={toolId}
                        className="pb-2 last:border-0 last:pb-0"
                      >
                        <SingleToolView
                          toolInvocations={toolInvocationsForId}
                          onApproval={onApproval}
                        />
                      </div>
                    )
                  })}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

type SingleToolViewProps = {
  toolInvocations: ToolInvocationUIPart[]
  defaultOpen?: boolean
  className?: string
  onApproval?: (approvalId: string, approved: boolean) => void
}

function SingleToolView({
  toolInvocations,
  defaultOpen = false,
  className,
  onApproval,
}: SingleToolViewProps) {
  // Group by toolCallId and pick the most informative state
  const groupedTools = toolInvocations.reduce(
    (acc, item) => {
      const { toolCallId } = item.toolInvocation
      if (!acc[toolCallId]) {
        acc[toolCallId] = []
      }
      acc[toolCallId].push(item)
      return acc
    },
    {} as Record<string, ToolInvocationUIPart[]>
  )

  // For each toolCallId, get the most informative state (result > call > requested)
  const toolsToDisplay = Object.values(groupedTools)
    .map((group) => {
      const resultTool = group.find(
        (item) => item.toolInvocation.state === "result"
      )
      const approvalTool = group.find(
        (item) => item.toolInvocation.state === "approval-requested"
      )
      const callTool = group.find(
        (item) => item.toolInvocation.state === "call"
      )
      const partialCallTool = group.find(
        (item) => item.toolInvocation.state === "partial-call"
      )

      // Return the most informative one
      return resultTool || approvalTool || callTool || partialCallTool
    })
    .filter(Boolean) as ToolInvocationUIPart[]

  if (toolsToDisplay.length === 0) return null

  // If there's only one tool, display it directly
  if (toolsToDisplay.length === 1) {
    return (
      <SingleToolCard
        toolData={toolsToDisplay[0]}
        defaultOpen={defaultOpen}
        className={className}
        onApproval={onApproval}
      />
    )
  }

  // If there are multiple tools, show them in a list
  return (
    <div className={className}>
      <div className="space-y-4">
        {toolsToDisplay.map((tool) => (
          <SingleToolCard
            key={tool.toolInvocation.toolCallId}
            toolData={tool}
            defaultOpen={defaultOpen}
            onApproval={onApproval}
          />
        ))}
      </div>
    </div>
  )
}

// New component to handle individual tool cards
function SingleToolCard({
  toolData,
  defaultOpen = false,
  className,
  onApproval,
}: {
  toolData: ToolInvocationUIPart
  defaultOpen?: boolean
  className?: string
  onApproval?: (approvalId: string, approved: boolean) => void
}) {
  const [isExpanded, setIsExpanded] = useState(defaultOpen)
  const { toolInvocation } = toolData
  const { state, toolName, toolCallId, args, approval } = toolInvocation
  const isLoading = state === "call"
  const isCompleted = state === "result"
  const isApprovalRequested = state === "approval-requested"
  const result = isCompleted ? toolInvocation.result : undefined
  const isWebSearch = toolName === "web_search"
  const ToolIcon = TOOL_ICONS[toolName] ?? Wrench

  // Parse the result JSON if available
  const { parsedResult, parseError } = useMemo((): {
    parsedResult: unknown
    parseError: string | null
  } => {
    if (!isCompleted || !result) return { parsedResult: null, parseError: null }

    try {
      if (Array.isArray(result)) return { parsedResult: result, parseError: null }

      if (
        typeof result === "object" &&
        result !== null &&
        "content" in result
      ) {
        const content = (result as {
          content?: Array<{ type?: string; text?: string }>
        }).content
        const textContent = content?.find((item) => item.type === "text")
        if (!textContent?.text) return { parsedResult: null, parseError: null }

        try {
          return {
            parsedResult: JSON.parse(textContent.text) as unknown,
            parseError: null,
          }
        } catch {
          return { parsedResult: textContent.text, parseError: null }
        }
      }

      return { parsedResult: result, parseError: null }
    } catch {
      return { parsedResult: null, parseError: "Failed to parse result" }
    }
  }, [isCompleted, result])

  // Format the arguments for display
  const formattedArgs = args
    ? Object.entries(args).map(([key, value]) => (
        <div key={key} className="mb-1">
          <span className="text-muted-foreground font-medium">{key}:</span>{" "}
          <span className="font-mono">
            {typeof value === "object"
              ? value === null
                ? "null"
                : Array.isArray(value)
                  ? value.length === 0
                    ? "[]"
                    : JSON.stringify(value)
                  : JSON.stringify(value)
              : String(value)}
          </span>
        </div>
      ))
    : null

  // Render generic results based on their structure
  const renderResults = () => {
    if (!parsedResult) return "No result data available"

    if (typeof parsedResult === "object" && parsedResult !== null) {
      const obj = parsedResult as Record<string, unknown>

      // Native shell tool: show the terminal output instead of raw JSON.
      if (toolName === "shell") {
        const stdout = typeof obj.stdout === "string" ? obj.stdout : ""
        const stderr = typeof obj.stderr === "string" ? obj.stderr : ""
        return (
          <div className="space-y-2 font-mono text-xs">
            <div className="text-muted-foreground flex flex-wrap gap-3">
              <span>exit {String(obj.exitCode ?? "—")}</span>
              {typeof obj.durationMs === "number" && (
                <span>{obj.durationMs} ms</span>
              )}
              {obj.timedOut === true && (
                <span className="text-red-500">timed out</span>
              )}
            </div>
            {stdout && (
              <pre className="whitespace-pre-wrap break-words">{stdout}</pre>
            )}
            {stderr && (
              <pre className="whitespace-pre-wrap break-words text-red-500">
                {stderr}
              </pre>
            )}
            {!stdout && !stderr && (
              <span className="text-muted-foreground">No output</span>
            )}
          </div>
        )
      }

      // Native read tool: show the numbered lines as plain text.
      if (toolName === "read_file" && typeof obj.content === "string") {
        return (
          <pre className="whitespace-pre-wrap break-words font-mono text-xs">
            {obj.content}
          </pre>
        )
      }

      // Native edit tool: a one-line summary beats a JSON blob.
      if (toolName === "edit_file" && obj.ok === true) {
        return (
          <div className="text-sm">
            {obj.created === true ? "Created" : "Updated"}{" "}
            <span className="font-mono">{String(obj.path)}</span>{" "}
            <span className="text-muted-foreground">
              ({String(obj.replacements)} replacement
              {obj.replacements === 1 ? "" : "s"})
            </span>
          </div>
        )
      }
    }

    // Handle array of items with url, title, and snippet (like search results)
    if (Array.isArray(parsedResult) && parsedResult.length > 0) {
      const items = parsedResult as Array<{
        url: string
        title: string
        snippet?: string
      }>
      // Check if items look like search results
      if (
        items[0] &&
        typeof items[0] === "object" &&
        "url" in items[0] &&
        "title" in items[0]
      ) {
        return (
          <div className="space-y-3">
            {items.map(
              (
                item: { url: string; title: string; snippet?: string },
                index: number
              ) => (
                <div
                  key={index}
                  className="border-border border-b pb-3 last:border-0 last:pb-0"
                >
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary group flex items-center gap-1 font-medium hover:underline"
                  >
                    {item.title}
                    <Link className="h-3 w-3 opacity-70 transition-opacity group-hover:opacity-100" />
                  </a>
                  <div className="text-muted-foreground mt-1 font-mono text-xs">
                    {item.url}
                  </div>
                  {item.snippet && (
                    <div className="mt-1 line-clamp-2 text-sm">
                      {item.snippet}
                    </div>
                  )}
                </div>
              )
            )}
          </div>
        )
      }

      // Generic array display
      return (
        <div className="font-mono text-xs">
          <pre className="whitespace-pre-wrap">
            {JSON.stringify(parsedResult, null, 2)}
          </pre>
        </div>
      )
    }

    // Handle object results
    if (typeof parsedResult === "object" && parsedResult !== null) {
      const resultObj = parsedResult as Record<string, unknown>
      const title = typeof resultObj.title === "string" ? resultObj.title : null
      const htmlUrl =
        typeof resultObj.html_url === "string" ? resultObj.html_url : null

      return (
        <div>
          {title && <div className="mb-2 font-medium">{title}</div>}
          {htmlUrl && (
            <div className="mb-2">
              <a
                href={htmlUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary flex items-center gap-1 hover:underline"
              >
                <span className="font-mono">{htmlUrl}</span>
                <Link className="h-3 w-3 opacity-70" />
              </a>
            </div>
          )}
          <div className="font-mono text-xs">
            <pre className="whitespace-pre-wrap">
              {JSON.stringify(parsedResult, null, 2)}
            </pre>
          </div>
        </div>
      )
    }

    // Handle string results
    if (typeof parsedResult === "string") {
      return <div className="whitespace-pre-wrap">{parsedResult}</div>
    }

    // Fallback
    return "No result data available"
  }

  // Special rendering for web_search when loading
  if (isWebSearch && isLoading) {
    console.log('[ToolInvocation] Showing web search animation')
    return (
      <div
        className={cn(
          "border-border flex flex-col gap-0 overflow-hidden rounded-md border bg-blue-50/50 dark:bg-blue-950/30",
          className
        )}
      >
        <WebSearchAnimation />
      </div>
    )
  }

  // Log for debugging
  if (isWebSearch) {
    console.log('[ToolInvocation] Web search tool - Loading:', isLoading, 'Completed:', isCompleted)
  }

  return (
    <div
      className={cn(
        "border-border flex flex-col gap-0 overflow-hidden rounded-md border",
        className
      )}
    >
      <button
        onClick={(e) => {
          e.preventDefault()
          setIsExpanded(!isExpanded)
        }}
        type="button"
        className="hover:bg-accent flex w-full flex-row items-center rounded-t-md px-3 py-2 transition-colors"
      >
        <div className="flex flex-1 flex-row items-center gap-2 text-left text-base">
          <ToolIcon className="text-muted-foreground size-4" />
          <span className="font-mono text-sm">{toolName}</span>
          <AnimatePresence mode="popLayout" initial={false}>
            {isLoading || isApprovalRequested ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.9, filter: "blur(2px)" }}
                animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                exit={{ opacity: 0, scale: 0.9, filter: "blur(2px)" }}
                transition={{ duration: 0.15 }}
                key="loading"
              >
                <div
                  className={
                    isApprovalRequested
                      ? "inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-xs text-amber-700 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-400"
                      : "inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-xs text-blue-700 dark:border-blue-800 dark:bg-blue-950/30 dark:text-blue-400"
                  }
                >
                  {isApprovalRequested ? (
                    <ShieldCheck className="mr-1 h-3 w-3" />
                  ) : (
                    <Spinner className="mr-1 h-3 w-3 animate-spin" />
                  )}
                  {isApprovalRequested ? "Approval needed" : "Running"}
                </div>
              </motion.div>
            ) : (
              <motion.div
                initial={{ opacity: 0, scale: 0.9, filter: "blur(2px)" }}
                animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                exit={{ opacity: 0, scale: 0.9, filter: "blur(2px)" }}
                transition={{ duration: 0.15 }}
                key="completed"
              >
                <div className="inline-flex items-center rounded-full border border-green-200 bg-green-50 px-1.5 py-0.5 text-xs text-green-700 dark:border-green-800 dark:bg-green-950/30 dark:text-green-400">
                  <CheckCircle className="mr-1 h-3 w-3" />
                  Completed
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <CaretDown
          className={cn(
            "h-4 w-4 transition-transform",
            isExpanded ? "rotate-180 transform" : ""
          )}
        />
      </button>

      {isApprovalRequested && approval && (
        <div className="border-t border-amber-200 bg-amber-50/60 px-3 py-2 dark:border-amber-900 dark:bg-amber-950/20">
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
                Approval required
              </p>
              <p className="text-muted-foreground mt-0.5 text-xs">
                Allow the model to run{" "}
                <span className="font-mono">{toolName}</span>
                {typeof args?.command === "string" ? (
                  <>
                    :{" "}
                    <span className="font-mono break-all">{args.command}</span>
                  </>
                ) : typeof args?.path === "string" ? (
                  <>
                    {" on "}
                    <span className="font-mono break-all">{args.path}</span>
                  </>
                ) : null}
                ?
              </p>
              <div className="mt-2 flex items-center gap-2">
                <Button
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => onApproval?.(approval.id, true)}
                  disabled={!onApproval}
                >
                  Allow
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 text-xs"
                  onClick={() => onApproval?.(approval.id, false)}
                  disabled={!onApproval}
                >
                  <XCircle className="size-3.5" />
                  Deny
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={TRANSITION}
            className="overflow-hidden"
          >
            <div className="space-y-3 px-3 pt-3 pb-3">
              {/* Arguments section */}
              {args && Object.keys(args).length > 0 && (
                <div>
                  <div className="text-muted-foreground mb-1 text-xs font-medium">
                    Arguments
                  </div>
                  <div className="bg-background rounded border p-2 text-sm">
                    {formattedArgs}
                  </div>
                </div>
              )}

              {/* Result section */}
              {isCompleted && (
                <div>
                  <div className="text-muted-foreground mb-1 text-xs font-medium">
                    Result
                  </div>
                  <div className="bg-background max-h-60 overflow-auto rounded border p-2 text-sm">
                    {parseError ? (
                      <div className="text-red-500">{parseError}</div>
                    ) : (
                      renderResults()
                    )}
                  </div>
                </div>
              )}

              {/* Tool call ID */}
              <div className="text-muted-foreground flex items-center justify-between text-xs">
                <div className="flex items-center">
                  <Code className="mr-1 inline size-3" />
                  Tool Call ID:{" "}
                  <span className="ml-1 font-mono">{toolCallId}</span>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
