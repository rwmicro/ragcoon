import type { IngestionSettings, RetrievalSettings } from "./types"
import { DEFAULT_INGESTION_SETTINGS, DEFAULT_RETRIEVAL_SETTINGS } from "./types"

/**
 * Preset values for the RAG settings.
 *
 * A preset is a partial settings object: applying one only touches the fields
 * it declares, and the active preset is detected by comparing exactly those
 * fields against the current settings. Anything else — a tweaked slider, a
 * flipped switch — makes no preset match, which the UI renders as "Custom".
 * A highlighted preset that no longer reflects reality would be worse than
 * none at all.
 *
 * Two families, on two different axes:
 * - retrieval: a speed/quality trade-off, applied instantly;
 * - ingestion: a content-type profile for the *next* upload (the uploader
 *   reads these settings at ingestion time).
 */

// ─── Retrieval: speed vs quality ─────────────────────────────────────────────

export type RetrievalPresetId = "fast" | "balanced" | "quality"

const pickRetrievalDefaults = (
  ...keys: (keyof RetrievalSettings)[]
): Partial<RetrievalSettings> =>
  Object.fromEntries(keys.map((k) => [k, DEFAULT_RETRIEVAL_SETTINGS[k]]))

export const RETRIEVAL_PRESETS: Record<
  RetrievalPresetId,
  Partial<RetrievalSettings>
> = {
  // Latency first: vector search only, nothing that adds an LLM round-trip
  // or a reranking pass before the answer starts.
  fast: {
    topK: 3,
    hybridSearch: false,
    useReranking: false,
    strategy: "basic",
  },
  // The shipped defaults, spelled as a preset so "Balanced" and "Reset"
  // agree by construction instead of by coincidence.
  balanced: pickRetrievalDefaults(
    "topK",
    "hybridSearch",
    "useReranking",
    "strategy"
  ),
  // Recall first: HyDE rewrites the query through the LLM before retrieval,
  // reranking orders the larger candidate set. Noticeably slower.
  quality: {
    topK: 8,
    hybridSearch: true,
    useReranking: true,
    strategy: "hyde",
    numHypotheticalDocs: 3,
    hydeFusion: "rrf",
  },
}

// ─── Ingestion: content type ─────────────────────────────────────────────────

export type IngestionPresetId = "auto" | "documentation" | "long-documents" | "notes"

const pickIngestionDefaults = (
  ...keys: (keyof IngestionSettings)[]
): Partial<IngestionSettings> =>
  Object.fromEntries(keys.map((k) => [k, DEFAULT_INGESTION_SETTINGS[k]]))

export const INGESTION_PRESETS: Record<
  IngestionPresetId,
  Partial<IngestionSettings>
> = {
  // The shipped defaults ("smart" resolves to semantic at upload time).
  auto: pickIngestionDefaults("chunkingStrategy", "chunkSize", "chunkOverlap"),
  // Markdown/docs sites: heading-aware splitting keeps sections intact, and
  // sections are short enough that smaller chunks stay coherent.
  documentation: {
    chunkingStrategy: "markdown",
    chunkSize: 800,
    chunkOverlap: 150,
  },
  // Long PDFs (papers, reports): bigger chunks preserve argumentative context,
  // more overlap survives mid-paragraph page breaks.
  "long-documents": {
    chunkingStrategy: "semantic",
    chunkSize: 1200,
    chunkOverlap: 250,
  },
  // Short notes: small recursive chunks — semantic grouping has little to work
  // with when documents are a paragraph long.
  notes: {
    chunkingStrategy: "recursive",
    chunkSize: 500,
    chunkOverlap: 100,
  },
}

// ─── Matching ────────────────────────────────────────────────────────────────

/**
 * Return the id of the preset whose declared fields all equal the current
 * settings, or null when none matches ("Custom").
 */
export function matchPreset<T extends object>(
  presets: Record<string, Partial<T>>,
  current: T
): string | null {
  for (const [id, values] of Object.entries(presets)) {
    const matches = Object.entries(values).every(
      ([key, value]) => current[key as keyof T] === value
    )
    if (matches) return id
  }
  return null
}
