import {
  mean,
  percent,
  retrievalHit,
  tokenF1,
  tokenize,
} from "../eval/metrics"

describe("tokenize", () => {
  it("lowercases, strips punctuation and diacritics", () => {
    expect(tokenize("L'Équipe — déjà vu!")).toEqual(["l", "equipe", "deja", "vu"])
  })

  it("returns an empty array for empty input", () => {
    expect(tokenize("   ")).toEqual([])
  })
})

describe("tokenF1", () => {
  it("is 1 for identical answers", () => {
    expect(tokenF1("the cat sat", "the cat sat")).toBe(1)
  })

  it("is 0 when nothing overlaps", () => {
    expect(tokenF1("alpha beta", "gamma delta")).toBe(0)
  })

  it("rewards partial overlap", () => {
    const f1 = tokenF1("the cat sat on the mat", "the cat sat")
    expect(f1).toBeGreaterThan(0.5)
    expect(f1).toBeLessThan(1)
  })

  it("handles repeated tokens without over-counting", () => {
    const f1 = tokenF1("cat cat cat", "cat")
    // precision 1/3, recall 1 → F1 0.5
    expect(f1).toBeCloseTo(0.5)
  })
})

describe("retrievalHit", () => {
  const sources = [
    { content: "The ingestion pipeline normalises documents before chunking." },
    { content: "Unrelated material about cooking." },
  ]

  it("is true when half of the reference tokens appear in a source", () => {
    expect(retrievalHit(sources, "documents before chunking")).toBe(true)
  })

  it("is false when no source covers the reference", () => {
    expect(retrievalHit(sources, "quantum chromodynamics lattice")).toBe(false)
  })

  it("falls back to non-empty retrieval when there is no reference", () => {
    expect(retrievalHit(sources)).toBe(true)
    expect(retrievalHit([])).toBe(false)
  })
})

describe("mean / percent", () => {
  it("ignores non-finite values", () => {
    expect(mean([1, Number.NaN, 3])).toBe(2)
    expect(mean([Number.NaN])).toBeNaN()
  })

  it("formats ratios", () => {
    expect(percent(0.5)).toBe("50.0%")
    expect(percent(Number.NaN)).toBe("n/a")
  })
})
