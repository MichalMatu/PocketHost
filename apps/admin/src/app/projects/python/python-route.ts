export function pythonProjectPath(id: string, tab: string) {
  return "/projects?runtime=python&project=" + encodeURIComponent(id) + "&tab=" + encodeURIComponent(tab)
}
