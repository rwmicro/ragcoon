#!/usr/bin/env tsx
/**
 * RAG evaluation harness.
 *
 * Without a measurement loop, every retrieval knob (HyDE, Graph RAG, MMR,
 * reranking, top-k…) is a guess. This script runs a small question/answer
 * dataset against the Python backend and reports quality metrics, so preset
 * changes can be compared instead of felt.
 *
 * Usage:
 *   npm run eval:rag -- --dataset scripts/eval/dataset.example.json --collection <id>
 *   npm run eval:rag -- --dataset ... --collection ... --preset quality
 *   npm run eval:rag -- --help
 *
 * It prefers the backend's own `/evaluate` endpoint (RAGAS-style metrics when
 * available) and falls back to a local token-F1 / retrieval-hit evaluation
 * built on `/query`, so it still says something useful on older backends.
 */

import fs from "node:fs"
import path from "node:path"
import { buildRagQueryPayload } from "../lib/rag-settings-store/payload"
import { RETRIEVAL_PRESETS } from "../lib/rag-settings-store/presets"
import type { RetrievalSettings } from "../lib/rag-settings-store/types"
import { mean, percent, retrievalHit, tokenF1, type EvalSource } from "../lib/eval/metrics"

type EvalItem = {
  question: string
  ground_truth?: string
  collection_id?: string
}

type Source = EvalSource

type ItemResult = {
  question: string
  answer: string
  sources: Source[]
  answerF1: number
  retrievalHit: boolean
  latencyMs: number
  error?: string
}

type ParsedArgs = {
  dataset: string
  collection?: string
  preset?: keyof typeof RETRIEVAL_PRESETS
  topK?: number
  limit?: number
  out: string
  baseUrl: string
  help?: boolean
}

const DEFAULT_DATASET = path.join("scripts", "eval", "dataset.example.json")
const DEFAULT_OUT = "rag-eval-report.json"

function parseArgs(argv: string[]): ParsedArgs {
  const args: ParsedArgs = {
    dataset: DEFAULT_DATASET,
    out: DEFAULT_OUT,
    baseUrl:
      process.env.RAG_API_URL ??
      process.env.NEXT_PUBLIC_RAG_API_URL ??
      "http://localhost:8001",
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const next = () => {
      const value = argv[++i]
      if (!value) throw new Error(`Missing value for ${arg}`)
      return value
    }

    switch (arg) {
      case "--dataset":
        args.dataset = next()
        break
      case "--collection":
        args.collection = next()
        break
      case "--preset":
        args.preset = next() as ParsedArgs["preset"]
        break
      case "--top-k":
        args.topK = Number(next())
        break
      case "--limit":
        args.limit = Number(next())
        break
      case "--out":
        args.out = next()
        break
      case "--base-url":
        args.baseUrl = next()
        break
      case "--help":
      case "-h":
        args.help = true
        break
      default:
        throw new Error(`Unknown argument: ${arg}`)
    }
  }

  return args
}

function printHelp() {
  console.log(`RAG evaluation harness

Options:
  --dataset <path>     JSON dataset (default: ${DEFAULT_DATASET})
  --collection <id>    Collection to query (default: item.collection_id)
  --preset <name>      fast | balanced | quality (default: balanced)
  --top-k <n>          Override the preset's top_k
  --limit <n>          Evaluate only the first n questions
  --out <path>         Report path (default: ${DEFAULT_OUT})
  --base-url <url>     RAG backend (default: $RAG_API_URL or localhost:8001)
  -h, --help           Show this help

Dataset format: [{ "question": "...", "ground_truth": "...", "collection_id": "..." }]
`)
}

function loadDataset(file: string): EvalItem[] {
  const raw = fs.readFileSync(file, "utf-8")
  const parsed = JSON.parse(raw)
  const items: unknown = Array.isArray(parsed) ? parsed : parsed?.items
  if (!Array.isArray(items)) {
    throw new Error("Dataset must be an array, or an object with an `items` array")
  }

  return items.map((item, index) => {
    if (!item || typeof item !== "object") {
      throw new Error(`Dataset item ${index} is not an object`)
    }
    const { question, ground_truth, collection_id } = item as Record<string, unknown>
    if (typeof question !== "string" || !question.trim()) {
      throw new Error(`Dataset item ${index} has no non-empty "question"`)
    }
    return {
      question,
      ...(typeof ground_truth === "string" ? { ground_truth } : {}),
      ...(typeof collection_id === "string" ? { collection_id } : {}),
    }
  })
}

function presetRetrieval(
  presetName: keyof typeof RETRIEVAL_PRESETS | undefined,
  topK?: number
): Partial<RetrievalSettings> {
  const preset = presetName ? RETRIEVAL_PRESETS[presetName] : undefined
  const merged = { ...(preset ?? {}) }
  if (Number.isFinite(topK) && topK) merged.topK = topK
  return merged
}

async function fetchJson(url: string, init: RequestInit): Promise<unknown> {
  const response = await fetch(url, init)
  const text = await response.text()
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}: ${text.slice(0, 300)}`)
  }
  return text ? JSON.parse(text) : {}
}

async function tryBackendEvaluate(
  baseUrl: string,
  collection: string,
  dataset: EvalItem[]
): Promise<Record<string, unknown> | null> {
  try {
    const result = await fetchJson(`${baseUrl}/evaluate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ collection_id: collection, dataset }),
    })
    return result as Record<string, unknown>
  } catch {
    return null
  }
}

async function queryOne(
  baseUrl: string,
  collection: string,
  item: EvalItem,
  retrieval: Partial<RetrievalSettings>
): Promise<ItemResult> {
  const started = Date.now()
  const payload = buildRagQueryPayload({
    ragSettings: { retrieval },
    query: item.question,
    collectionId: collection,
    stream: false,
  })

  try {
    const response = (await fetchJson(`${baseUrl}/query`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })) as { answer?: string; sources?: Source[] }

    const answer = response.answer ?? ""
    const sources = response.sources ?? []
    return {
      question: item.question,
      answer,
      sources,
      answerF1: item.ground_truth ? tokenF1(answer, item.ground_truth) : Number.NaN,
      retrievalHit: retrievalHit(sources, item.ground_truth),
      latencyMs: Date.now() - started,
    }
  } catch (error) {
    return {
      question: item.question,
      answer: "",
      sources: [],
      answerF1: 0,
      retrievalHit: false,
      latencyMs: Date.now() - started,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    printHelp()
    return
  }

  const dataset = loadDataset(args.dataset)
  const items = args.limit && args.limit > 0 ? dataset.slice(0, args.limit) : dataset
  const collection = args.collection ?? items.find((item) => item.collection_id)?.collection_id

  if (!collection) {
    throw new Error(
      "No collection given. Pass --collection <id>, or set collection_id on the dataset entries."
    )
  }

  console.log(`Dataset:    ${args.dataset} (${items.length} questions)`)
  console.log(`Collection: ${collection}`)
  console.log(`Backend:    ${args.baseUrl}`)

  const backendReport = await tryBackendEvaluate(args.baseUrl, collection, items)
  if (backendReport) {
    const outPath = path.resolve(args.out)
    fs.writeFileSync(outPath, JSON.stringify(backendReport, null, 2))
    console.log("\nBackend /evaluate report:")
    console.log(JSON.stringify(backendReport, null, 2).slice(0, 2000))
    console.log(`\nSaved to ${outPath}`)
    return
  }

  console.log("\n/evaluate unavailable — falling back to per-question /query scoring.\n")

  const retrieval = presetRetrieval(args.preset, args.topK)
  const results: ItemResult[] = []
  for (const item of items) {
    const itemCollection = item.collection_id ?? collection
    const result = await queryOne(args.baseUrl, itemCollection, item, retrieval)
    results.push(result)
    const status = result.error ? `ERROR ${result.error}` : `F1 ${percent(result.answerF1)}`
    console.log(`- ${item.question.slice(0, 70)} — ${status} (${result.latencyMs} ms)`)
  }

  const summary = {
    preset: args.preset ?? "custom",
    questions: results.length,
    answerF1: mean(results.map((result) => result.answerF1)),
    retrievalHitRate: mean(results.map((result) => (result.retrievalHit ? 1 : 0))),
    avgLatencyMs: mean(results.map((result) => result.latencyMs)),
    errors: results.filter((result) => result.error).length,
  }

  const report = { generatedAt: new Date().toISOString(), summary, results }
  const outPath = path.resolve(args.out)
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2))

  console.log("\nSummary:")
  console.log(`  Answer token F1:      ${percent(summary.answerF1)}`)
  console.log(`  Retrieval hit rate:   ${percent(summary.retrievalHitRate)}`)
  console.log(`  Avg latency:          ${summary.avgLatencyMs.toFixed(0)} ms`)
  console.log(`  Errors:               ${summary.errors}`)
  console.log(`\nSaved to ${outPath}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
