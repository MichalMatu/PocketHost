import { createContext } from "react"

export type SidebarScrollMode = "desktop" | "compact"

export type SidebarScrollStore = {
  read: (mode: SidebarScrollMode) => number
  save: (mode: SidebarScrollMode, top: number) => void
}

// In-memory per-router store. It survives page remounts, not browser reloads.
export function createSidebarScrollStore(): SidebarScrollStore {
  const positions = { desktop: 0, compact: 0 }
  return {
    read: mode => positions[mode],
    save: (mode, top) => { positions[mode] = Math.max(0, top) },
  }
}

export const SidebarScrollContext = createContext<SidebarScrollStore | null>(null)
