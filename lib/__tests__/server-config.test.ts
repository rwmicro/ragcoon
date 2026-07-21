import {
  getLMStudioBaseUrl,
  getOllamaBaseUrl,
  getRagApiUrl,
} from "../server-config"

/**
 * These guard the bug that made the Docker image unusable: the backend URLs
 * used to be read from NEXT_PUBLIC_* variables, which Next inlines at build
 * time, so the values baked into the image ignored the runtime environment.
 * Every accessor here must be a live `process.env` lookup.
 */

const ENV_KEYS = [
  "RAG_API_URL",
  "NEXT_PUBLIC_RAG_API_URL",
  "OLLAMA_BASE_URL",
  "LMSTUDIO_BASE_URL",
] as const

let saved: Record<string, string | undefined>

beforeEach(() => {
  saved = {}
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key]
    delete process.env[key]
  }
})

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key]
    else process.env[key] = saved[key]
  }
})

describe("getRagApiUrl", () => {
  it("falls back to localhost when nothing is configured", () => {
    expect(getRagApiUrl()).toBe("http://localhost:8001")
  })

  it("reads RAG_API_URL at call time, not at module load", () => {
    process.env.RAG_API_URL = "http://host.docker.internal:8001"
    expect(getRagApiUrl()).toBe("http://host.docker.internal:8001")

    // The Docker regression: changing the env must change the result without
    // re-importing the module.
    process.env.RAG_API_URL = "http://rag-api:8001"
    expect(getRagApiUrl()).toBe("http://rag-api:8001")
  })

  it("prefers RAG_API_URL over the legacy NEXT_PUBLIC_ variable", () => {
    process.env.NEXT_PUBLIC_RAG_API_URL = "http://legacy:8001"
    process.env.RAG_API_URL = "http://current:8001"
    expect(getRagApiUrl()).toBe("http://current:8001")
  })

  it("still honours NEXT_PUBLIC_RAG_API_URL so existing setups keep working", () => {
    process.env.NEXT_PUBLIC_RAG_API_URL = "http://legacy:8001"
    expect(getRagApiUrl()).toBe("http://legacy:8001")
  })

  it("normalizes a missing scheme and trailing slashes", () => {
    process.env.RAG_API_URL = "host.docker.internal:8001/"
    expect(getRagApiUrl()).toBe("http://host.docker.internal:8001")
  })

  it("treats a blank value as unset", () => {
    process.env.RAG_API_URL = "   "
    expect(getRagApiUrl()).toBe("http://localhost:8001")
  })
})

describe("getOllamaBaseUrl", () => {
  it("defaults to localhost:11434", () => {
    expect(getOllamaBaseUrl()).toBe("http://localhost:11434")
  })

  it("reads OLLAMA_BASE_URL at call time and normalizes it", () => {
    process.env.OLLAMA_BASE_URL = "host.docker.internal:11434/"
    expect(getOllamaBaseUrl()).toBe("http://host.docker.internal:11434")
  })
})

describe("getLMStudioBaseUrl", () => {
  it("defaults to 0.0.0.0:1234", () => {
    expect(getLMStudioBaseUrl()).toBe("http://0.0.0.0:1234")
  })

  it("reads LMSTUDIO_BASE_URL at call time", () => {
    process.env.LMSTUDIO_BASE_URL = "http://host.docker.internal:1234"
    expect(getLMStudioBaseUrl()).toBe("http://host.docker.internal:1234")
  })
})
