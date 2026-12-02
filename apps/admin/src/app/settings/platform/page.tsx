import * as React from "react"
import { Link } from "react-router-dom"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"
import { TermuxBootObservation } from "./boot-observation"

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
  const [loading, setLoading] = React.useState(false)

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

  return <StandardPageLayout title="Platform" refreshDisabled={loading}
    onRefresh={() => setRefreshId(id => id + 1)}>
    <Card>
      <CardHeader><CardTitle><h2>Git / GitHub</h2></CardTitle>
        <CardDescription>Local checkout only · remote connectivity and credentials not checked</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <p role="status">{loading ? "Reading Git status…" : status?.git === "available"
          ? "Checkout " + status.checkout + " · origin " + status.origin : "Local Git unverified"}</p>
        {status?.head && <p className="text-sm text-muted-foreground">Local HEAD: <code>{status.head.slice(0, 12)}</code> · {status.branch}</p>}
      </CardContent>
    </Card>
    <TermuxBootObservation refreshToken={refreshId} />
    <Card>
      <CardHeader><CardTitle><h2>Related settings</h2></CardTitle></CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Link to="/settings/network" className={buttonVariants({ variant: "outline" })}>Configure LAN</Link>
        <Link to="/services/ssh" className={buttonVariants({ variant: "outline" })}>Inspect SSH</Link>
        <Link to="/services/runit" className={buttonVariants({ variant: "outline" })}>Manage Runit</Link>
      </CardContent>
    </Card>
  </StandardPageLayout>
}
