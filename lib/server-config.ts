/**
 * Server-side runtime configuration for the backend services.
 *
 * Next.js inlines every `process.env.NEXT_PUBLIC_*` reference at build time, so
 * those variables are frozen into the bundle and cannot be reconfigured when
 * running a prebuilt image. That is fine for the browser, which always talks to
 * the backend from the host, but it breaks server code running inside a
 * container: it needs to reach the backend through the Docker gateway, and that
 * address is only known at runtime.
 *
 * Server code must therefore read a non-public variable, which stays a genuine
 * runtime lookup. `NEXT_PUBLIC_RAG_API_URL` is still honoured as a fallback so
 * existing single-host setups keep working without any config change.
 */

import { normalizeBaseUrl } from "@/lib/url"

const DEFAULT_RAG_API_URL = "http://localhost:8001"
const DEFAULT_OLLAMA_BASE_URL = "http://localhost:11434"
const DEFAULT_LMSTUDIO_BASE_URL = "http://0.0.0.0:1234"

/**
 * Base URL of the Python RAG backend, as seen from the Next.js server.
 *
 * Set `RAG_API_URL` to configure it at runtime (e.g. in Docker, where the
 * backend lives on the host or in a sibling container).
 */
export function getRagApiUrl(): string {
  return normalizeBaseUrl(
    process.env.RAG_API_URL ?? process.env.NEXT_PUBLIC_RAG_API_URL,
    DEFAULT_RAG_API_URL
  )
}

/** Base URL of the Ollama server, as seen from the Next.js server. */
export function getOllamaBaseUrl(): string {
  return normalizeBaseUrl(process.env.OLLAMA_BASE_URL, DEFAULT_OLLAMA_BASE_URL)
}

/** Base URL of the LM Studio server, as seen from the Next.js server. */
export function getLMStudioBaseUrl(): string {
  return normalizeBaseUrl(
    process.env.LMSTUDIO_BASE_URL,
    DEFAULT_LMSTUDIO_BASE_URL
  )
}
