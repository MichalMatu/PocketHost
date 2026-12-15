/** Canonical route-backed workspace sections; legacy direct links remain valid. */
export const termuxWorkspaceItems = [
  { label: "Packages", to: "/packages" },
  { label: "Files", to: "/files" },
  { label: "Terminal", to: "/terminal" },
  { label: "Backups", to: "/backups" },
  { label: "Platform", to: "/settings/platform" },
  { label: "Diagnostics", to: "/termux/diagnostics" },
] as const

export function isTermuxWorkspacePath(path: string) {
  return path === "/termux/diagnostics/processes" || termuxWorkspaceItems.some(item => item.to === path)
}

export const settingsWorkspaceItems = [
  { label: "Network access", to: "/settings/network" },
  { label: "Appearance", to: "/settings/appearance" },
] as const

export function isSettingsWorkspacePath(path: string) {
  return settingsWorkspaceItems.some(item => item.to === path)
}
