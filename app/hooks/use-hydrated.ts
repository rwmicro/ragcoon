import { useSyncExternalStore } from "react"

/**
 * Whether the component has hydrated on the client.
 *
 * The usual spelling of this is `useState(false)` plus an effect that flips it
 * to `true`, which forces a guaranteed second render pass on every mount.
 * useSyncExternalStore expresses the same thing directly: React uses the server
 * snapshot while rendering on the server and during hydration, then the client
 * snapshot afterwards.
 *
 * Use it to gate markup that cannot match between server and client — a theme
 * that is only known from localStorage, a layout that depends on the viewport.
 */

// The value never changes after hydration, so there is nothing to subscribe to.
const subscribe = () => () => {}
const getSnapshot = () => true
const getServerSnapshot = () => false

export function useHydrated(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
