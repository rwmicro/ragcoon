/**
 * Pure scoring helpers for the RAG evaluation harness.
 *
 * Kept out of `scripts/eval-rag.ts` so they can be unit-tested without running
 * the CLI (which has side effects and needs a live backend).
 */

export type EvalSource = {
  content?: string
  metadata?: { filename?: string }
  score?: number
}

/** Lowercase, strip punctuation and diacritics, split on whitespace. */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
}

/** SQuAD-style token F1 between an answer and its reference. */
export function tokenF1(answer: string, reference: string): number {
  const predicted = tokenize(answer)
  const expected = tokenize(reference)
  if (predicted.length === 0 || expected.length === 0) return 0

  const expectedCounts = new Map<string, number>()
  for (const token of expected) {
    expectedCounts.set(token, (expectedCounts.get(token) ?? 0) + 1)
  }

  let overlap = 0
  for (const token of predicted) {
    const remaining = expectedCounts.get(token) ?? 0
    if (remaining > 0) {
      overlap++
      expectedCounts.set(token, remaining - 1)
    }
  }

  if (overlap === 0) return 0
  const precision = overlap / predicted.length
  const recall = overlap / expected.length
  return (2 * precision * recall) / (precision + recall)
}

/**
 * Did retrieval surface the reference answer?
 *
 * A source counts as a hit when at least half of the reference tokens appear in
 * it. This is a heuristic (chunks are longer than answers) but it is stable and
 * dependency-free; `/evaluate` remains the authoritative metric when available.
 */
export function retrievalHit(sources: EvalSource[], groundTruth?: string): boolean {
  if (!groundTruth) return sources.length > 0
  const wanted = tokenize(groundTruth)
  if (wanted.length === 0) return sources.length > 0

  return sources.some((source) => {
    const content = new Set(tokenize(source.content ?? ""))
    if (content.size === 0) return false
    const matched = wanted.filter((token) => content.has(token)).length
    return matched / wanted.length >= 0.5
  })
}

export function mean(values: number[]): number {
  const finite = values.filter((value) => Number.isFinite(value))
  if (finite.length === 0) return Number.NaN
  return finite.reduce((sum, value) => sum + value, 0) / finite.length
}

export function percent(value: number): string {
  return Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : "n/a"
}
