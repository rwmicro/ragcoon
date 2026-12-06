"use client"

import { useSyncExternalStore } from "react"

const subscribe = () => () => {}

/**
 * True once the component has mounted on the client.
 *
 * `useState(false)` + `useEffect(() => setMounted(true))` is the usual trick,
 * but it triggers the `react-hooks/set-state-in-effect` lint error and an extra
 * cascading render. `useSyncExternalStore` gives the same hydration-safe
 * result (false on the server and during hydration, true afterwards) without
 * writing state from an effect.
 */
export function useMounted(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  )
}
