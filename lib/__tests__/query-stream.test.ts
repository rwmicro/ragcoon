import { queryStream } from "../api"

/**
 * The SSE fixtures below are verbatim captures from the live backend
 * (rag-backend v2.0.0), not invented shapes — notably the "no relevant
 * documents" outcome, which arrives as a status event with status:"error"
 * followed by a plain-text tail. That outcome is a legitimate answer and must
 * reach onChunk, never onError.
 */

function sseResponse(body: string): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(body))
      controller.close()
    },
  })
  return new Response(stream, {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  })
}

async function run(body: string) {
  const chunks: string[] = []
  const errors: Error[] = []
  global.fetch = jest
    .fn()
    .mockResolvedValue(sseResponse(body)) as unknown as typeof fetch

  await queryStream(
    { query: "q", collection_id: "c" },
    (text) => chunks.push(text),
    () => {},
    (err) => errors.push(err)
  )
  return { chunks, errors }
}

afterEach(() => {
  jest.restoreAllMocks()
})

const NO_DOCS_EVENT =
  'data: {"type": "status", "status": "error", "message": "No relevant documents found (threshold: 0%)"}\n'
// Deliberately WITHOUT a trailing newline: that is how the live backend ends
// the stream, and an unterminated last line used to die in the parser's buffer.
const NO_DOCS_TAIL =
  "No relevant documents found for your query. All retrieved documents had relevance scores below 0%."

describe("queryStream — no relevant documents (relevance floor)", () => {
  it("delivers the plain-text tail as the answer, without an error", async () => {
    const { chunks, errors } = await run(
      'data: {"type": "status", "status": "started", "message": "Starting RAG pipeline"}\n\n' +
        NO_DOCS_EVENT +
        "\n" +
        NO_DOCS_TAIL
    )

    expect(errors).toHaveLength(0)
    // The full tail, not the shorter event message the fallback would give.
    expect(chunks.join(" ")).toContain("No relevant documents found for your query")
    expect(chunks.join(" ")).toContain("relevance scores below")
  })

  it("falls back to the event's message when the tail is missing", async () => {
    // The spec only promises the SSE error event; the tail is an observed
    // extra. If the backend ever drops it, the user must still see something.
    const { chunks, errors } = await run(NO_DOCS_EVENT)

    expect(errors).toHaveLength(0)
    expect(chunks).toEqual(["No relevant documents found (threshold: 0%)"])
  })

  it("does not duplicate the message when both event and tail arrive", async () => {
    const { chunks } = await run(NO_DOCS_EVENT + "\n" + NO_DOCS_TAIL)

    const occurrences = chunks
      .join(" ")
      .match(/No relevant documents found/g)
    expect(occurrences).toHaveLength(1)
  })
})

describe("queryStream — normal flow unaffected", () => {
  it("streams tokens and skips progress status events", async () => {
    const { chunks, errors } = await run(
      'data: {"type": "status", "status": "started", "message": "x"}\n\n' +
        'data: {"token": "Hello "}\n\n' +
        'data: {"token": "world"}\n\n' +
        "data: [DONE]\n"
    )

    expect(errors).toHaveLength(0)
    expect(chunks).toEqual(["Hello ", "world"])
  })
})
