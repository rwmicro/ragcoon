"use client"

import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  deleteDocument,
  DocumentDeleteConflictError,
  pinDocument,
  unpinDocument,
  type RAGCollection,
} from "@/lib/api/rag"
import { cn } from "@/lib/utils"
import { CircleNotch, PushPin, Trash, Warning } from "@phosphor-icons/react"
import { useState } from "react"
import { toast } from "sonner"

type CollectionDocumentsProps = {
  collection: RAGCollection
  /** Called with the fresh collection state after any successful mutation. */
  onCollectionChange: (collection: RAGCollection) => void
}

/**
 * Per-document actions inside the edit-collection dialog: pin/unpin and
 * delete.
 *
 * A pinned document's full content is injected into every query of the
 * collection, bypassing retrieval (the server caps it around 2000 tokens).
 * Pinned state comes from `pinned_files`, which is absent on collections
 * created before the feature — treated as empty, never as an error.
 */
export function CollectionDocuments({
  collection,
  onCollectionChange,
}: CollectionDocumentsProps) {
  // Filename currently being mutated; disables that row's actions.
  const [busyFile, setBusyFile] = useState<string | null>(null)
  // 409 from delete: the index cannot be rebuilt without loss. The backend's
  // message is actionable ("re-ingest this collection") and shown verbatim,
  // inline rather than in a transient toast.
  const [conflict, setConflict] = useState<{ file: string; message: string } | null>(null)

  const pinnedFiles = collection.pinned_files ?? []

  const togglePin = async (filename: string) => {
    const pinned = pinnedFiles.includes(filename)
    setBusyFile(filename)
    try {
      const response = pinned
        ? await unpinDocument(collection.id, filename)
        : await pinDocument(collection.id, filename)

      // The response's pinned_files is the authoritative post-operation state.
      onCollectionChange({ ...collection, pinned_files: response.pinned_files })
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to update pin"
      )
    } finally {
      setBusyFile(null)
    }
  }

  const removeDocument = async (filename: string) => {
    if (!confirm(`Delete "${filename}" from this collection?`)) return

    setBusyFile(filename)
    setConflict(null)
    try {
      await deleteDocument(collection.id, filename)
      // Deleting also unpins server-side; mirror both locally.
      onCollectionChange({
        ...collection,
        files: collection.files.filter((f) => f !== filename),
        file_count: Math.max(0, collection.file_count - 1),
        pinned_files: pinnedFiles.filter((f) => f !== filename),
      })
      toast.success(`Deleted "${filename}"`)
    } catch (error) {
      if (error instanceof DocumentDeleteConflictError) {
        // Nothing was deleted server-side.
        setConflict({ file: filename, message: error.message })
      } else {
        toast.error(
          error instanceof Error ? error.message : "Failed to delete document"
        )
      }
    } finally {
      setBusyFile(null)
    }
  }

  if (collection.files.length === 0) return null

  return (
    <div className="space-y-2">
      <div>
        <p className="text-sm font-semibold">Documents</p>
        <p className="text-muted-foreground text-xs">
          Pinned documents are included in full in every query of this
          collection, bypassing retrieval.
        </p>
      </div>

      <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border p-1.5">
        {collection.files.map((filename) => {
          const pinned = pinnedFiles.includes(filename)
          const busy = busyFile === filename
          const chunks = collection.file_metadata?.[filename]?.chunks

          return (
            <div
              key={filename}
              className={cn(
                "flex items-center gap-2 rounded-md px-2 py-1.5",
                pinned ? "bg-primary/5" : "hover:bg-accent/40"
              )}
            >
              <PushPin
                weight={pinned ? "fill" : "regular"}
                className={cn(
                  "size-3.5 shrink-0",
                  pinned ? "text-primary" : "text-muted-foreground/40"
                )}
              />
              <span className="min-w-0 flex-1 truncate text-xs font-medium">
                {filename}
              </span>
              {chunks !== undefined && (
                <span className="text-muted-foreground shrink-0 text-[10px] tabular-nums">
                  {chunks} chunks
                </span>
              )}

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-6 shrink-0"
                    disabled={busy}
                    onClick={() => togglePin(filename)}
                    aria-label={pinned ? `Unpin ${filename}` : `Pin ${filename}`}
                    aria-pressed={pinned}
                  >
                    {busy ? (
                      <CircleNotch className="size-3.5 animate-spin" />
                    ) : (
                      <PushPin
                        weight={pinned ? "fill" : "regular"}
                        className={cn("size-3.5", pinned && "text-primary")}
                      />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  {pinned
                    ? "Unpin — go back to normal retrieval"
                    : "Pin — inject the whole document into every query"}
                </TooltipContent>
              </Tooltip>

              <Button
                variant="ghost"
                size="icon"
                className="text-muted-foreground hover:text-destructive size-6 shrink-0"
                disabled={busy}
                onClick={() => removeDocument(filename)}
                aria-label={`Delete ${filename}`}
              >
                <Trash className="size-3.5" />
              </Button>
            </div>
          )
        })}
      </div>

      {conflict && (
        <div className="border-destructive/30 bg-destructive/5 flex items-start gap-2 rounded-lg border p-3">
          <Warning className="text-destructive mt-0.5 size-4 shrink-0" />
          <div className="text-xs">
            <p className="font-medium">
              &ldquo;{conflict.file}&rdquo; was not deleted
            </p>
            <p className="text-muted-foreground mt-0.5">{conflict.message}</p>
          </div>
        </div>
      )}
    </div>
  )
}
