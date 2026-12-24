import { useCallback, useRef } from "react"

export type HostingHeadingRef = (node: HTMLElement | null) => void

/** Focus the destination only when the project or catalog changes, not on tab or data changes. */
export function useHostingRouteFocus(scope: string, routeSelection = false): HostingHeadingRef {
  // A router may remount the Node workspace during a catalog selection.
  const announced = useRef<string | null>(routeSelection ? null : scope)
  return useCallback((node: HTMLElement | null) => {
    const heading = node?.closest<HTMLElement>("h2")
    if (!heading || announced.current === scope) return
    announced.current = scope
    const doc = heading.ownerDocument
    const active = doc.activeElement
    if (active && active !== doc.body && active !== doc.documentElement && active.isConnected) return
    heading.tabIndex = -1
    heading.focus()
  }, [scope])
}
