import {
  INGESTION_PRESETS,
  matchPreset,
  RETRIEVAL_PRESETS,
} from "../presets"
import {
  DEFAULT_INGESTION_SETTINGS,
  DEFAULT_RETRIEVAL_SETTINGS,
} from "../types"

describe("matchPreset", () => {
  it("returns the preset whose declared fields all match", () => {
    const current = { ...DEFAULT_RETRIEVAL_SETTINGS, ...RETRIEVAL_PRESETS.fast }
    expect(matchPreset(RETRIEVAL_PRESETS, current)).toBe("fast")
  })

  it("returns null — Custom — as soon as one managed field deviates", () => {
    const current = {
      ...DEFAULT_RETRIEVAL_SETTINGS,
      ...RETRIEVAL_PRESETS.fast,
      topK: 4,
    }
    expect(matchPreset(RETRIEVAL_PRESETS, current)).toBeNull()
  })

  it("ignores fields no preset declares, so unrelated tweaks keep the highlight", () => {
    const current = {
      ...DEFAULT_RETRIEVAL_SETTINGS,
      ...RETRIEVAL_PRESETS.quality,
      showDebugInfo: true, // not part of any preset
    }
    expect(matchPreset(RETRIEVAL_PRESETS, current)).toBe("quality")
  })
})

describe("retrieval presets", () => {
  it("'balanced' is exactly the shipped defaults, so Reset lands on it", () => {
    expect(matchPreset(RETRIEVAL_PRESETS, DEFAULT_RETRIEVAL_SETTINGS)).toBe(
      "balanced"
    )
  })

  it("presets are mutually exclusive: applying one never matches another", () => {
    for (const [id, values] of Object.entries(RETRIEVAL_PRESETS)) {
      const current = { ...DEFAULT_RETRIEVAL_SETTINGS, ...values }
      expect(matchPreset(RETRIEVAL_PRESETS, current)).toBe(id)
    }
  })

  it("'quality' pins the HyDE tuning it depends on, so tweaking it shows Custom", () => {
    const current = {
      ...DEFAULT_RETRIEVAL_SETTINGS,
      ...RETRIEVAL_PRESETS.quality,
      numHypotheticalDocs: 5,
    }
    expect(matchPreset(RETRIEVAL_PRESETS, current)).toBeNull()
  })
})

describe("ingestion presets", () => {
  it("'auto' is exactly the shipped defaults", () => {
    expect(matchPreset(INGESTION_PRESETS, DEFAULT_INGESTION_SETTINGS)).toBe(
      "auto"
    )
  })

  it("presets are mutually exclusive", () => {
    for (const [id, values] of Object.entries(INGESTION_PRESETS)) {
      const current = { ...DEFAULT_INGESTION_SETTINGS, ...values }
      expect(matchPreset(INGESTION_PRESETS, current)).toBe(id)
    }
  })

  it("declares only ingestion-time fields, never the embedding model", () => {
    // Switching content type must not silently swap the embedding model —
    // that would make new chunks incomparable with existing collections.
    for (const values of Object.values(INGESTION_PRESETS)) {
      expect(values).not.toHaveProperty("embeddingModel")
      expect(values).not.toHaveProperty("useOllamaEmbedding")
    }
  })
})
