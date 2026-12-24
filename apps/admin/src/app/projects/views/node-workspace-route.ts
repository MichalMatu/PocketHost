export const tabs = [
  ["overview", "Overview"], ["source", "Source"], ["build", "Dependencies & build"],
  ["deployments", "Deployments"], ["logs", "Logs"], ["traffic", "Traffic"],
  ["data", "Data"], ["public-access", "Public access"], ["backups", "Backups"], ["settings", "Settings"],
] as const
export function nodeWorkspaceTab(value: string | null) {
  return value !== null && tabs.some(([key]) => key === value) ? value : "overview"
}
