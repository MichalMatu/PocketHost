export type SiteTab = "Overview" | "Files" | "Versions" | "Traffic" | "Public access" | "Logs" | "Backups" | "Settings"

const tabs: Record<string, SiteTab> = {
  overview: "Overview", files: "Files", deployments: "Versions", versions: "Versions",
  logs: "Logs", traffic: "Traffic", "public-access": "Public access", backups: "Backups", settings: "Settings",
}

export function siteWorkspaceTab(value: string | null): SiteTab {
  return value && Object.hasOwn(tabs, value) ? tabs[value] : "Overview"
}

export function siteTabQuery(tab: SiteTab): string {
  return tab === "Versions" ? "deployments" : tab.toLowerCase().replace(" ", "-")
}

export function siteDetailPath(id: string, tab?: SiteTab): string {
  return "/sites/" + encodeURIComponent(id) + (tab ? "?tab=" + siteTabQuery(tab) : "")
}
