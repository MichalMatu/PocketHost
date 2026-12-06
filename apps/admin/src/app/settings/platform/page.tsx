import * as React from "react"
import { RefreshStatus } from "@/components/refresh-status"
import { ContentLoading } from "@/components/content-loading"
import { WorkspaceNavigation } from "@/components/workspace-navigation"
import { settingsWorkspaceItems } from "@/config/management-workspaces"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { TermuxBootObservation } from "./boot-observation"
import { GitHubAccountPanel } from "./github-account-panel"

type GitStatus = {
  version: 1
  mode: "read-only"
  scope: "running-panel-checkout"
  observedAt: string
  git: "available" | "unavailable"
  checkout: "clean" | "dirty" | "unverified"
  branch: "attached" | "detached" | "unverified"
  origin: "github" | "other" | "missing" | "unverified"
  head: string | null
  credentials: "not-checked"
  remoteConnectivity: "not-checked"
  operations: "none"
}
async function inspect<T>(route: string, signal: AbortSignal): Promise<T> {
  const boundedSignal = AbortSignal.any([signal, AbortSignal.timeout(10_000)])
  const response = await fetch(route, { cache: "no-store", credentials: "same-origin", signal: boundedSignal })
  if (!response.ok) throw new Error("platform-status-unavailable")
  return await response.json() as T
}

export default function PlatformPage() {
  const [status, setStatus] = React.useState<GitStatus | null>(null)
  const [refreshId, setRefreshId] = React.useState(0)
  const [loading, setLoading] = React.useState(true)

  React.useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) setLoading(true)
    })
    void inspect<GitStatus>("/api/v1/termux-admin?mode=git-workspace", controller.signal)
      .then(git => {
        if (controller.signal.aborted) return
        setStatus(git && git.version === 1 && git.mode === "read-only" &&
          git.scope === "running-panel-checkout" && git.credentials === "not-checked" &&
          git.remoteConnectivity === "not-checked" && git.operations === "none" ? git : null)
      })
      .catch(() => { if (!controller.signal.aborted) setStatus(null) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [refreshId])

  return <StandardPageLayout title="Platform" refreshDisabled={loading} refreshPending={loading}
    onRefresh={() => setRefreshId(id => id + 1)}>
    <WorkspaceNavigation label="Settings sections" items={settingsWorkspaceItems} active="/settings/platform" />
    <Card>
      <CardHeader><CardTitle><h2>Git / GitHub</h2></CardTitle>
        <CardDescription>Local checkout · GitHub repository access</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <RefreshStatus pageRead pending={loading}>
          {status?.git === "available" ? "Checkout " + status.checkout + " · origin " + status.origin :
            loading ? <span className="sr-only">Reading Git status…</span> : "Local Git unverified"}
        </RefreshStatus>
        {status?.head ? <p className="text-sm text-muted-foreground">Local HEAD: <code>{status.head.slice(0, 12)}</code> · {status.branch}</p> :
          loading ? <ContentLoading rows={1} className="max-w-sm" /> : null}
        <GitHubAccountPanel refreshToken={refreshId} />
      </CardContent>
    </Card>
    <TermuxBootObservation refreshToken={refreshId} />
  </StandardPageLayout>
}
