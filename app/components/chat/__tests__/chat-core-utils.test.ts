import {
  mergeRagSettings,
  normalizeChatErrorMessage,
  setBounded,
  stripAttachments,
} from "../chat-core-utils"
import type { AISettings } from "@/lib/ai-settings-store/provider"

const aiSettings = {
  enableGraphRAG: true,
  graphExpansionDepth: 2,
  graphAlpha: 0.5,
  enableHyDE: false,
  hydeFusion: "rrf",
  numHypotheticalDocs: 3,
  enableMultiQuery: true,
  numQueryVariations: 4,
  enableMultilingual: true,
  queryLanguage: "fr",
  useMultilingualEmbeddings: true,
  useMultilingualBM25: false,
  useMultilingualHyDE: false,
  useMultilingualClassifier: true,
  detectLanguage: true,
  enableMultiHop: false,
  maxHops: 2,
  enableContrastive: true,
  enableMMR: true,
  mmrLambda: 0.7,
  enableAdaptiveAlpha: false,
} as unknown as AISettings

describe("mergeRagSettings", () => {
  it("maps the camelCase UI settings onto the backend's snake_case payload", () => {
    const merged = mergeRagSettings({}, aiSettings)

    expect(merged.use_graph_rag).toBe(true)
    expect(merged.graph_expansion_depth).toBe(2)
    expect(merged.query_language).toBe("fr")
    expect(merged.enable_mmr).toBe(true)
    expect(merged.mmr_lambda).toBe(0.7)
  })

  it("keeps RAG settings that the AI settings do not override", () => {
    const merged = mergeRagSettings({ top_k: 12, custom: "keep" }, aiSettings)

    expect(merged.top_k).toBe(12)
    expect(merged.custom).toBe("keep")
  })

  it("lets the AI settings win over a colliding RAG setting", () => {
    const merged = mergeRagSettings({ use_graph_rag: false }, aiSettings)

    expect(merged.use_graph_rag).toBe(true)
  })
})

describe("stripAttachments", () => {
  it("removes experimental_attachments, which the SDK would turn into tool_result parts", () => {
    const [msg] = stripAttachments([
      { id: "1", content: "hi", experimental_attachments: [{ url: "x" }] },
    ])

    expect(msg).not.toHaveProperty("experimental_attachments")
    expect(msg).toMatchObject({ id: "1", content: "hi" })
  })

  it("leaves messages without attachments untouched", () => {
    expect(stripAttachments([{ id: "1", content: "hi" }])).toEqual([
      { id: "1", content: "hi" },
    ])
  })

  it("does not mutate the input", () => {
    const input = [
      { id: "1", content: "hi", experimental_attachments: [{ url: "x" }] },
    ]
    stripAttachments(input)
    expect(input[0]).toHaveProperty("experimental_attachments")
  })
})

describe("setBounded", () => {
  it("evicts the oldest entry once the cap is reached", () => {
    const map = new Map<string, number>()
    setBounded(map, "a", 1, 2)
    setBounded(map, "b", 2, 2)
    setBounded(map, "c", 3, 2)

    expect(map.size).toBe(2)
    expect(map.has("a")).toBe(false)
    expect([...map.keys()]).toEqual(["b", "c"])
  })

  it("updates in place without evicting when the key already exists", () => {
    const map = new Map<string, number>()
    setBounded(map, "a", 1, 2)
    setBounded(map, "b", 2, 2)
    setBounded(map, "a", 99, 2)

    expect(map.size).toBe(2)
    expect(map.get("a")).toBe(99)
    expect(map.has("b")).toBe(true)
  })

  it("keeps the map bounded over many inserts — the leak this guards", () => {
    const map = new Map<string, number>()
    for (let i = 0; i < 1000; i++) {
      setBounded(map, `k${i}`, i, 100)
    }
    expect(map.size).toBe(100)
    expect(map.has("k999")).toBe(true)
  })
})

describe("normalizeChatErrorMessage", () => {
  it("replaces opaque transport failures with something actionable", () => {
    expect(normalizeChatErrorMessage(new Error("fetch failed"))).toBe(
      "Something went wrong. Please try again."
    )
    expect(normalizeChatErrorMessage(new Error("An error occurred"))).toBe(
      "Something went wrong. Please try again."
    )
  })

  it("falls back when the error carries no message", () => {
    expect(normalizeChatErrorMessage(new Error(""))).toBe(
      "Something went wrong. Please try again."
    )
  })

  it("preserves a meaningful message", () => {
    expect(normalizeChatErrorMessage(new Error("Model llama3 not found"))).toBe(
      "Model llama3 not found"
    )
  })
})
