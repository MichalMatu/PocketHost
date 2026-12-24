import type { PanelAuthStatus } from "./panel-auth-client"

export function isProtectedPanelEntry(status: PanelAuthStatus | null | undefined): boolean {
  return status != null && "entry" in status && status.entry === "remote"
}
