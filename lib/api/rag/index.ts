/**
 * RAG API client.
 *
 * Split by domain; this barrel keeps `@/lib/api/rag` as the single import path
 * so call sites did not have to change.
 */

export * from "./collections"
export * from "./ingestion"
export * from "./query"
export * from "./system"
