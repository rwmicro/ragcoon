import * as React from "react"

/**
 * Track whether the viewport is below a breakpoint.
 *
 * A media query is external state, so it is read through useSyncExternalStore
 * rather than mirrored into React state from an effect: that avoids the extra
 * render on mount and lets React use the server snapshot during hydration
 * instead of briefly reporting the wrong value.
 */

function createSubscribe(breakpoint: number) {
  return (onStoreChange: () => void) => {
    const mql = window.matchMedia(`(max-width: ${breakpoint - 1}px)`)
    mql.addEventListener("change", onStoreChange)
    return () => mql.removeEventListener("change", onStoreChange)
  }
}

// There is no viewport on the server; match the previous behaviour of
// reporting "not below the breakpoint" until the client takes over.
const getServerSnapshot = () => false

export function useBreakpoint(breakpoint: number) {
  const subscribe = React.useMemo(
    () => createSubscribe(breakpoint),
    [breakpoint]
  )

  const getSnapshot = React.useCallback(
    () => window.innerWidth < breakpoint,
    [breakpoint]
  )

  return React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
