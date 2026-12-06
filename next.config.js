/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',

  // Cache Components (stable in Next 16.4): prerender a static shell for
  // routes/parts that opt in with `use cache`, and stream the rest.
  cacheComponents: true,

  images: {
    // Local-first app: skip the image optimizer entirely. Remote images come
    // from arbitrary favicon / web-search hosts, so an allowlist would need
    // `**` — which turns the optimizer into an open proxy. `unoptimized` lets
    // the browser fetch the original URL directly instead.
    unoptimized: true,
  },

  // Optimize for production
  compress: true,
  poweredByHeader: false,

  // Logging
  logging: {
    fetches: {
      fullUrl: false,
    },
  },

  // Auto-memoize components/hooks at build time (React 19 + React Compiler),
  // removing the need for most manual useMemo/useCallback/React.memo.
  reactCompiler: true,

  // Prefetch only the static shell of a route; dynamic data is fetched when
  // the user actually navigates. Requires `cacheComponents`.
  partialPrefetching: true,

  experimental: {
    serverActions: {
      bodySizeLimit: '10mb',
    },
    // Tree-shake barrel exports of large icon / UI packages so only the
    // components actually used are bundled.
    optimizePackageImports: [
      'lucide-react',
      '@phosphor-icons/react',
    ],
  },
}

module.exports = nextConfig
