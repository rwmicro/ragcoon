import { normalizeBaseUrl } from "../url"

describe("normalizeBaseUrl", () => {
  const FALLBACK = "http://localhost:8001"

  it("falls back on empty, blank or missing values", () => {
    expect(normalizeBaseUrl(undefined, FALLBACK)).toBe(FALLBACK)
    expect(normalizeBaseUrl(null, FALLBACK)).toBe(FALLBACK)
    expect(normalizeBaseUrl("", FALLBACK)).toBe(FALLBACK)
    expect(normalizeBaseUrl("   ", FALLBACK)).toBe(FALLBACK)
  })

  it("prepends http:// when the scheme is missing", () => {
    // The exact shape that shipped in .env and broke the voice backend.
    expect(normalizeBaseUrl("host.docker.internal:8002", FALLBACK)).toBe(
      "http://host.docker.internal:8002"
    )
    expect(normalizeBaseUrl("localhost:1234", FALLBACK)).toBe(
      "http://localhost:1234"
    )
  })

  it("preserves an existing scheme, including https", () => {
    expect(normalizeBaseUrl("https://rag.example.com", FALLBACK)).toBe(
      "https://rag.example.com"
    )
    expect(normalizeBaseUrl("HTTP://example.com", FALLBACK)).toBe(
      "HTTP://example.com"
    )
  })

  it("strips trailing slashes so callers can append paths", () => {
    expect(normalizeBaseUrl("http://localhost:8001/", FALLBACK)).toBe(
      "http://localhost:8001"
    )
    expect(normalizeBaseUrl("http://localhost:8001///", FALLBACK)).toBe(
      "http://localhost:8001"
    )
  })

  it("trims surrounding whitespace", () => {
    expect(normalizeBaseUrl("  http://localhost:8001  ", FALLBACK)).toBe(
      "http://localhost:8001"
    )
  })

  it("produces a value the URL parser accepts", () => {
    const url = normalizeBaseUrl("host.docker.internal:8002", FALLBACK)
    expect(() => new URL(`${url}/tts`)).not.toThrow()
    expect(new URL(`${url}/tts`).href).toBe("http://host.docker.internal:8002/tts")
  })
})
