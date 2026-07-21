"use client"

import { useEffect } from "react"

/**
 * Registers the service worker that makes the app installable.
 *
 * Registration is deliberately late (on mount, after hydration) so it never
 * competes with the first paint or the initial data fetches.
 */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return

    // Registering from a non-secure origin throws; localhost counts as secure,
    // so this only bites when the app is served over plain HTTP from a LAN
    // address. That is a valid way to run RagCoon, so fail quietly.
    navigator.serviceWorker.register("/sw.js").catch((error) => {
      console.debug("Service worker registration skipped:", error)
    })
  }, [])

  return null
}
