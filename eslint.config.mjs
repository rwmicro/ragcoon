import nextCoreWebVitals from "eslint-config-next/core-web-vitals"
import nextTypescript from "eslint-config-next/typescript"

// eslint-config-next ships a native flat config since v16, so the
// @eslint/eslintrc FlatCompat shim is no longer needed (and now throws on it).
const eslintConfig = [
  {
    ignores: [
      ".next/**",
      "dist-scripts/**",
      "next-env.d.ts",
      "coverage/**",
    ],
  },
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    // Plain CommonJS config files: `require` is the correct idiom here, and the
    // TypeScript-oriented rules do not apply.
    files: ["*.config.js", "*.config.mjs"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
]

export default eslintConfig
