import { usePageReadRegistration } from "@/contexts/page-read-context"
import * as React from "react"
import { ContentLoading } from "@/components/content-loading"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useActionConfirmation } from "@/components/action-confirmation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Feedback } from "./admin-actions-feedback"
import { action, inspect } from "./admin-actions-api"

type ResticStatus = { initialized: boolean; repositoryPresent: boolean; keyPresent: boolean }
type ResticSnapshot = { id: string; time: string; paths: string[] }

export function ResticActions({ detected, detectionPending = false, detectionError = false, refreshToken = 0 }: { detected: boolean; detectionPending?: boolean; detectionError?: boolean; refreshToken?: number }) {
  const [status, setStatus] = React.useState<ResticStatus | null>(null)
  const [snapshots, setSnapshots] = React.useState<ResticSnapshot[] | null>(null)
  const [busy, setBusy] = React.useState(false)
  const registerRead = usePageReadRegistration()
  const [error, setError] = React.useState<string | null>(null)
  const [done, setDone] = React.useState<string | null>(null)
  const refresh = React.useCallback(async () => {
    const current = await inspect<{ restic: ResticStatus }>("restic-status")
    setStatus(current.restic)
    if (current.restic.initialized) {
      const result = await inspect<{ snapshots: ResticSnapshot[] }>("restic-snapshots")
      if (!Array.isArray(result.snapshots) || result.snapshots.length > 40 ||
          !result.snapshots.every(item => /^[a-f0-9]{64}$/.test(item.id) && typeof item.time === "string"))
        throw new Error("Invalid Restic snapshots")
      setSnapshots(result.snapshots)
    } else setSnapshots([])
  }, [])
  React.useEffect(() => {
    if (!detected) return
    let active = true
    const finish = registerRead?.()
    void inspect<{ restic: ResticStatus }>("restic-status").then(async current => {
      if (!active) return
      setStatus(current.restic)
      if (current.restic.initialized) {
        const result = await inspect<{ snapshots: ResticSnapshot[] }>("restic-snapshots")
        if (active) setSnapshots(result.snapshots)
      } else setSnapshots([])
    }).catch(() => { if (active) setError("Restic state cannot be inspected.") })
      .finally(() => finish?.())
    return () => { active = false; finish?.() }
  }, [detected, refreshToken, registerRead])
  const confirmation = useActionConfirmation(
    JSON.stringify([refreshToken, status, snapshots]), !busy && detected && !detectionPending && !detectionError,
  )
  const run = async (operation: "init" | "backup" | "check" | "restore" | "forget", snapshot?: string) => {
    if (busy || !detected) return
    const question = operation === "backup" ? "Back up the H3 workspace into the local encrypted Restic repository?" :
      operation === "restore" ? "Restore snapshot into a separate staging directory? The current workspace will not be overwritten." :
      operation === "forget" ? "Permanently forget and prune the selected Restic snapshot?" :
      operation === "init" ? "Initialize the encrypted Restic repository and local recovery key?" :
      "Run Restic repository consistency check?"
    const label = operation === "backup" ? "Create backup" : operation === "restore" ? "Restore to staging" :
      operation === "forget" ? "Delete snapshot" : operation === "init" ? "Initialize repository" : "Check repository"
    if (!await confirmation.confirm({
      title: label,
      description: question + (snapshot ? " Snapshot: " + snapshot : ""),
      confirmLabel: label,
      destructive: operation === "forget",
    })) return
    setBusy(true); setError(null); setDone(null)
    try {
      const result = await action<{ result?: { restoredTo?: string } }>({
        action: "restic", name: operation, path: snapshot,
      })
      await refresh()
      setDone(operation === "restore" && result.result?.restoredTo
        ? "Restored into staging: " + result.result.restoredTo
        : "Restic " + operation + " completed")
    } catch {
      setError("Restic operation failed or repository is unavailable; no success was assumed.")
    } finally { setBusy(false) }
  }
  return <Card>
    <CardHeader>
      <CardTitle><h2>Encrypted Restic backups</h2></CardTitle>
      <CardDescription>Workspace only · encrypted locally. Store a separate recovery-key copy.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-3">
    {!detected && (detectionPending ? <ContentLoading label="Checking Restic…" /> : <p role="status" className="text-muted-foreground text-sm">{detectionError ? "Restic detection unavailable." : "Restic not detected."}</p>)}
    {detected && <>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{!status ? "Repository unverified" : status.initialized ? "Repository initialized" : "Repository not initialized"}</Badge>

      </div>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || status?.initialized === true}
          onClick={() => void run("init")}>Initialize repository</Button>
        <Button disabled={busy}
          onClick={() => void run("backup")}>Create Restic backup</Button>
        <Button variant="outline" disabled={busy || !status?.initialized}
          onClick={() => void run("check")}>Check repository</Button>
      </div>
      <div className="max-h-64 space-y-2 overflow-auto">
        {snapshots === null && !error && <ContentLoading label="Reading Restic snapshots" rows={2} />}
        {snapshots?.map(item => <div className="flex flex-wrap items-center justify-between gap-2 border-b py-2" key={item.id}>
          <div>
            <p className="text-sm">{item.time.slice(0, 19).replace("T", " ")}</p>
            <p className="font-mono text-xs text-muted-foreground">{item.id.slice(0, 16)}…</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy}
              onClick={() => void run("restore", item.id)}>Restore to staging</Button>
            <Button variant="outline" disabled={busy}
              onClick={() => void run("forget", item.id)}>Forget / Prune</Button>
          </div>
        </div>)}
        {snapshots?.length === 0 && <p className="text-muted-foreground text-xs">No Restic backups in this repository.</p>}
      </div>
    </>}
    {busy && <p role="status">Running the selected Restic command…</p>}
    <Feedback error={error} done={done} />
    <p className="text-muted-foreground text-xs">Restore uses isolated staging; not an off-device backup.</p>
    {confirmation.dialog}
    </CardContent>
  </Card>
}
