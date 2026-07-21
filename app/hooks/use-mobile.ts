import { useBreakpoint } from "./use-breakpoint"

const MOBILE_BREAKPOINT = 768

/** Convenience wrapper around the shared breakpoint subscription. */
export function useIsMobile() {
  return useBreakpoint(MOBILE_BREAKPOINT)
}
