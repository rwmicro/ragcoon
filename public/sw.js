/**
 * Minimal service worker — deliberately caches nothing.
 *
 * It exists so the browser offers to install the app; it is not an offline
 * story. RagCoon is useless without its local backends (the Node server, the
 * Python RAG API, Ollama), so pretending to work offline would only produce a
 * shell that errors on every action.
 *
 * Caching here would also be actively harmful: Next serves content-hashed
 * assets and streams SSE from /api/rag/query/stream. A cache-first worker
 * would hand back stale JavaScript after a rebuild and buffer live responses.
 *
 * If real offline support is ever wanted, it belongs behind a proper strategy
 * (stale-while-revalidate for static assets, never for /api), not here.
 */

// Replace any previous worker immediately rather than waiting for every tab to
// close, so a stale worker cannot outlive a deploy.
self.addEventListener("install", () => {
  self.skipWaiting()
})

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim())
})

// Pass-through. The handler must exist for the app to count as installable,
// but not calling respondWith() lets the browser do its normal networking.
self.addEventListener("fetch", () => {})
