import { isTrustedLocalRequest } from "../local-only"

function makeRequest(headers: Record<string, string>, url = "http://localhost:3000/api/chat") {
  return new Request(url, { headers })
}

describe("isTrustedLocalRequest", () => {
  const original = process.env.ALLOW_REMOTE_ACCESS

  afterEach(() => {
    if (original === undefined) delete process.env.ALLOW_REMOTE_ACCESS
    else process.env.ALLOW_REMOTE_ACCESS = original
  })

  it("accepts a loopback Host header", () => {
    expect(isTrustedLocalRequest(makeRequest({ host: "localhost:3000" }))).toBe(true)
    expect(isTrustedLocalRequest(makeRequest({ host: "127.0.0.1:3000" }))).toBe(true)
    expect(isTrustedLocalRequest(makeRequest({ host: "[::1]:3000" }))).toBe(true)
  })

  it("rejects a spoofed Host header (DNS rebinding)", () => {
    // `req.url` still says localhost, so the header must be what is checked.
    expect(isTrustedLocalRequest(makeRequest({ host: "evil.example" }))).toBe(false)
  })

  it("rejects a cross-site Origin", () => {
    expect(
      isTrustedLocalRequest(
        makeRequest({ host: "localhost:3000", origin: "http://evil.example" })
      )
    ).toBe(false)
  })

  it("accepts a loopback Origin", () => {
    expect(
      isTrustedLocalRequest(
        makeRequest({ host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000" })
      )
    ).toBe(true)
  })

  it("falls back to the URL when no Host header is present", () => {
    expect(
      isTrustedLocalRequest(makeRequest({}, "http://127.0.0.1:3000/api/chat"))
    ).toBe(true)
  })

  it("honours the ALLOW_REMOTE_ACCESS escape hatch", () => {
    process.env.ALLOW_REMOTE_ACCESS = "true"
    expect(isTrustedLocalRequest(makeRequest({ host: "evil.example" }))).toBe(true)
  })
})
