import {
  deleteDocument,
  DocumentDeleteConflictError,
  pinDocument,
  unpinDocument,
} from "../api/rag"

function mockFetch(status: number, body: unknown) {
  const fn = jest.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    })
  )
  global.fetch = fn as unknown as typeof fetch
  return fn
}

afterEach(() => {
  jest.restoreAllMocks()
})

const PIN_OK = {
  success: true,
  collection_id: "col",
  filename: "a.md",
  pinned: true,
  pinned_files: ["a.md"],
}

describe("pinDocument / unpinDocument", () => {
  it("POSTs to the pin route and returns the authoritative pinned_files", async () => {
    const fetchMock = mockFetch(200, PIN_OK)
    const res = await pinDocument("col", "a.md")

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/rag/collections/col/documents/a.md/pin",
      { method: "POST" }
    )
    expect(res.pinned_files).toEqual(["a.md"])
  })

  it("DELETEs to unpin", async () => {
    const fetchMock = mockFetch(200, { ...PIN_OK, pinned: false, pinned_files: [] })
    await unpinDocument("col", "a.md")

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/rag/collections/col/documents/a.md/pin",
      { method: "DELETE" }
    )
  })

  it("encodes filenames, which routinely contain spaces", async () => {
    const fetchMock = mockFetch(200, PIN_OK)
    await pinDocument("col", "my report.pdf")

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/rag/collections/col/documents/my%20report.pdf/pin",
      { method: "POST" }
    )
  })

  it("surfaces the backend detail on 404 (collection or document missing)", async () => {
    mockFetch(404, { detail: "Document not found in collection" })
    await expect(pinDocument("col", "ghost.md")).rejects.toThrow(
      "Document not found in collection"
    )
  })
})

describe("deleteDocument — 409 conflict", () => {
  it("throws the dedicated error carrying the backend's actionable message", async () => {
    mockFetch(409, {
      detail:
        "Cannot rebuild index without loss — re-ingest this collection.",
    })

    // A distinct class so the UI can render it inline instead of a generic
    // toast; nothing was deleted server-side.
    await expect(deleteDocument("col", "a.md")).rejects.toThrow(
      DocumentDeleteConflictError
    )
    await expect(deleteDocument("col", "a.md")).rejects.toThrow(
      "re-ingest this collection"
    )
  })

  it("still succeeds normally on 200", async () => {
    mockFetch(200, { success: true, message: "deleted" })
    await expect(deleteDocument("col", "a.md")).resolves.toEqual({
      success: true,
      message: "deleted",
    })
  })
})
