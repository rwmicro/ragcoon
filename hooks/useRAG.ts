import { useCallback } from "react"
import { useRAGSettings } from "@/lib/rag-settings-store"
import type { RAGSettings } from "@/lib/rag-settings-store/types"

/**
 * Active collection + the raw persisted RAG settings.
 *
 * The settings used to be pre-mapped to the backend's snake_case payload here,
 * which meant a second mapping (and override rules) had to live in the chat
 * hook. The payload is now built once, server-side, by
 * `buildRagQueryPayload`; this hook only exposes the store's settings.
 *
 * The active collection is read straight from the store rather than mirrored in
 * local state: the store is the source of truth (and is persisted), so a copy
 * only risked drifting out of sync.
 */
export function useRAG() {
  const { settings, setLastCollectionId } = useRAGSettings()
  const activeCollectionId = settings.lastCollectionId

  const updateActiveCollectionId = useCallback(
    (id: string) => {
      setLastCollectionId(id)
    },
    [setLastCollectionId]
  )

  return {
    settings: settings as RAGSettings,
    activeCollectionId,
    setActiveCollectionId: updateActiveCollectionId,
    isEnabled: !!activeCollectionId,
  }
}
