import type { MetadataRoute } from "next"

/**
 * Web app manifest, served by Next at /manifest.webmanifest.
 *
 * Makes the app installable: a dedicated window with no address bar, plus a
 * launcher icon. It does not change how the app runs — the Node server, the
 * Python RAG backend and Ollama are still separate processes.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "RagCoon",
    short_name: "RagCoon",
    description:
      "Chat with your documents through a local RAG pipeline, with local and hosted models.",
    start_url: "/",
    // Opened from the launcher it should look like an app, but keep the OS
    // back/forward affordances rather than going fully chromeless.
    display: "standalone",
    orientation: "any",
    // Matches --background in globals.css, so the splash screen does not flash
    // a different colour than the app itself.
    background_color: "#ffffff",
    theme_color: "#ffffff",
    categories: ["productivity", "utilities"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        // Same asset, declared separately because Next's types don't accept the
        // spec's combined "any maskable". It is a photograph with the subject
        // centred, so an OS crop only loses background foliage.
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  }
}
