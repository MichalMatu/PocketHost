/** Canonical route-backed workspace sections; legacy direct links remain valid. */
export const termuxWorkspaceItems = [
  { label: "Packages", to: "/packages" },
  { label: "Files", to: "/files" },
  { label: "Terminal", to: "/terminal" },
  { label: "Backups", to: "/backups" },
] as const

export function isTermuxWorkspacePath(path: string) {
  return termuxWorkspaceItems.some(item => item.to === path)
}
