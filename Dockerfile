FROM node:24-alpine AS base

# ── Dependencies ──────────────────────────────────────────────────────────────
FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# ── Builder ───────────────────────────────────────────────────────────────────
FROM base AS builder
WORKDIR /app

# Next.js inlines NEXT_PUBLIC_* at build time, so these must be set here — they
# cannot be changed at runtime. They end up in the browser bundle, which means
# the values have to be reachable from the *user's browser*, not from inside the
# container. Server-side URLs (RAG_API_URL, OLLAMA_BASE_URL…) are read at
# runtime instead and must NOT be set here.
ARG NEXT_PUBLIC_RAG_API_URL=http://localhost:8001
ARG NEXT_PUBLIC_API_URL=http://localhost:8001
ARG NEXT_PUBLIC_VOICE_API_URL=http://localhost:8002
ENV NEXT_PUBLIC_RAG_API_URL=$NEXT_PUBLIC_RAG_API_URL \
    NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_VOICE_API_URL=$NEXT_PUBLIC_VOICE_API_URL

COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build && npm run init-db

# The runner stage only carries the standalone output, which has no `tsx`, so
# transpile the migration to plain JS here. It runs on every boot (see the
# entrypoint) and is idempotent.
RUN npx tsc scripts/migrate-database.ts \
      --outDir ./dist-scripts \
      --module commonjs \
      --target es2022 \
      --esModuleInterop \
      --skipLibCheck

# ── Runner ────────────────────────────────────────────────────────────────────
FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN addgroup --system --gid 1001 nodejs \
 && adduser  --system --uid 1001 nextjs

COPY --from=builder /app/public                          ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static     ./.next/static
# Keep an initialized DB as a default (used when no volume is present)
COPY --from=builder --chown=nextjs:nodejs /app/data      /app/data-default
COPY --from=builder --chown=nextjs:nodejs /app/dist-scripts ./dist-scripts
# Next's standalone tracer copies only the files its own bundle imports, which
# for `sqlite` means build/** without the package.json — enough for the server,
# but not enough for a bare `require("sqlite")`. The migration script runs
# outside that bundle, so give it the complete package. (`sqlite3` is already
# traced with its package.json and native binding, so it needs no help.)
COPY --from=deps --chown=nextjs:nodejs /app/node_modules/sqlite ./node_modules/sqlite

COPY --chown=nextjs:nodejs docker-entrypoint.sh /app/docker-entrypoint.sh
RUN chmod +x /app/docker-entrypoint.sh \
 # Pre-create /app/data owned by nextjs so the named volume inherits these
 # permissions on first mount instead of being created as root.
 && mkdir -p /app/data && chown nextjs:nodejs /app/data

USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENTRYPOINT ["/app/docker-entrypoint.sh"]
