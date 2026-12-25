import * as React from "react"
import { RefreshStatus } from "@/components/refresh-status"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GitHubAccountPanel } from "@/app/settings/platform/github-account-panel"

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

export default function GitHubPage() {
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

  return <StandardPageLayout title="GitHub" refreshDisabled={loading} refreshPending={loading}
    onRefresh={() => setRefreshId(id => id + 1)}>
    <Card>
      <CardHeader><CardTitle><h2>GitHub</h2></CardTitle>
        <CardDescription>Local checkout · GitHub repository access</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <RefreshStatus pageRead pending={loading}>
          {status?.git === "available" ? "Checkout " + status.checkout + " · origin " + status.origin :
            loading ? "Reading Git status…" : "Local Git unverified"}
        </RefreshStatus>
        <p className="text-sm text-muted-foreground">Local HEAD: <code>{status?.head?.slice(0, 12) ?? "—"}</code>{status?.head && " · " + status.branch}</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>Create a new empty private repository for Local Agent tasks: <a className="font-semibold underline" href="https://github.com/new?name=pockethost-agent&visibility=private" target="_blank" rel="noreferrer">Create private repository on GitHub</a> (no README, license or .gitignore).</li>
          <li>Create a fine-grained token for that repository only: Contents Read and write, Metadata Read-only.</li>
          <li>Paste the token below, Connect, then Test connection. Next, open Local Agent to finish pairing.</li>
        </ol>
        <GitHubAccountPanel refreshToken={refreshId} />
      </CardContent>
    </Card>
  </StandardPageLayout>
}
