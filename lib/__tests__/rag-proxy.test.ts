/**
 * @jest-environment node
 */
import { NextRequest } from "next/server"
import { proxyToRagBackend } from "../rag-proxy"

jest.mock("../logger", () => ({
  logger: { error: jest.fn(), warn: jest.fn(), debug: jest.fn(), info: jest.fn() },
}))

const BACKEND = "http://rag-backend:8001"

let fetchMock: jest.Mock

beforeEach(() => {
  process.env.RAG_API_URL = BACKEND
  fetchMock = jest.fn().mockResolvedValue(
    new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    })
  )
  global.fetch = fetchMock as unknown as typeof fetch
})

afterEach(() => {
  delete process.env.RAG_API_URL
  jest.restoreAllMocks()
})

/** The URL the proxy called through to. */
function calledUrl(): string {
  return fetchMock.mock.calls[0][0] as string
}

function calledInit(): RequestInit {
  return fetchMock.mock.calls[0][1] as RequestInit
}

describe("path forwarding", () => {
  it("targets the backend root when no segments are given", async () => {
    await proxyToRagBackend(new NextRequest("http://app.test/api/rag"))
    expect(calledUrl()).toBe(`${BACKEND}/`)
  })

  it("joins nested segments", async () => {
    await proxyToRagBackend(
      new NextRequest("http://app.test/api/rag/config/env"),
      ["config", "env"]
    )
    expect(calledUrl()).toBe(`${BACKEND}/config/env`)
  })

  it("re-encodes segments so names with spaces survive", async () => {
    await proxyToRagBackend(
      new NextRequest("http://app.test/api/rag/collections/my%20coll"),
      ["collections", "my coll"]
    )
    expect(calledUrl()).toBe(`${BACKEND}/collections/my%20coll`)
  })

  it("preserves the query string", async () => {
    await proxyToRagBackend(
      new NextRequest("http://app.test/api/rag/models?model_type=embedding&x=1"),
      ["models"]
    )
    expect(calledUrl()).toBe(`${BACKEND}/models?model_type=embedding&x=1`)
  })
})

describe("request forwarding", () => {
  it("forwards the method", async () => {
    await proxyToRagBackend(
      new NextRequest("http://app.test/api/rag/collections/a", {
        method: "DELETE",
      }),
      ["collections", "a"]
    )
    expect(calledInit().method).toBe("DELETE")
  })

  it("sends no body on GET", async () => {
    await proxyToRagBackend(new NextRequest("http://app.test/api/rag/stats"), [
      "stats",
    ])
    expect(calledInit().body).toBeUndefined()
  })

  it("streams the body on POST and marks the request half-duplex", async () => {
    await proxyToRagBackend(
      new NextRequest("http://app.test/api/rag/query", {
        method: "POST",
        body: JSON.stringify({ q: "hi" }),
        headers: { "content-type": "application/json" },
      }),
      ["query"]
    )
    const init = calledInit() as RequestInit & { duplex?: string }
    expect(init.body).toBeDefined()
    // Without duplex: "half", undici refuses to stream a request body.
    expect(init.duplex).toBe("half")
  })

  it("strips per-connection headers that must not be forwarded", async () => {
    await proxyToRagBackend(
      new NextRequest("http://app.test/api/rag/stats", {
        headers: {
          host: "app.test",
          connection: "keep-alive",
          "x-custom": "keep-me",
        },
      }),
      ["stats"]
    )
    const headers = calledInit().headers as Headers
    expect(headers.get("host")).toBeNull()
    expect(headers.get("connection")).toBeNull()
    expect(headers.get("x-custom")).toBe("keep-me")
  })
})

describe("response forwarding", () => {
  it("passes the status and body through", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ detail: "nope" }), { status: 404 })
    )
    const res = await proxyToRagBackend(
      new NextRequest("http://app.test/api/rag/missing"),
      ["missing"]
    )
    expect(res.status).toBe(404)
    await expect(res.json()).resolves.toEqual({ detail: "nope" })
  })

  it("drops content-encoding, which the runtime re-derives", async () => {
    fetchMock.mockResolvedValue(
      new Response("{}", {
        status: 200,
        headers: { "content-encoding": "gzip", "x-keep": "yes" },
      })
    )
    const res = await proxyToRagBackend(
      new NextRequest("http://app.test/api/rag/stats"),
      ["stats"]
    )
    expect(res.headers.get("content-encoding")).toBeNull()
    expect(res.headers.get("x-keep")).toBe("yes")
  })
})

describe("failure handling", () => {
  it("reports 502 with the server-resolved backend URL when unreachable", async () => {
    fetchMock.mockRejectedValue(new Error("fetch failed"))
    const res = await proxyToRagBackend(
      new NextRequest("http://app.test/api/rag/collections"),
      ["collections"]
    )
    expect(res.status).toBe(502)
    await expect(res.json()).resolves.toEqual({
      error: "RAG backend unreachable",
      details: "fetch failed",
      // The browser cannot discover this on its own — it is why the field exists.
      backendUrl: BACKEND,
    })
  })

  it("returns 499 rather than an error when the client aborted", async () => {
    const controller = new AbortController()
    const request = new NextRequest("http://app.test/api/rag/query/stream", {
      method: "POST",
      body: "{}",
      signal: controller.signal,
    })
    fetchMock.mockImplementation(() => {
      controller.abort()
      return Promise.reject(new Error("aborted"))
    })

    const res = await proxyToRagBackend(request, ["query", "stream"])
    expect(res.status).toBe(499)
  })
})
