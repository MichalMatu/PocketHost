export function nodeDetailPath(id: string, tab?: "logs" | "deployments"): string {
  return "/projects/" + encodeURIComponent(id) + (tab ? "?tab=" + tab : "")
}
