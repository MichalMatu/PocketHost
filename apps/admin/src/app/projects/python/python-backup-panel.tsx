import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { WorkspaceCard } from "@/components/project-workspace"
import { HostingLoading } from "@/components/hosting-loading"
import { formatBytes } from "@/lib/format-memory"
import { capturePythonSnapshot, readPythonSnapshots, stagePythonSnapshot, verifyPythonSnapshot,
  type PythonSnapshot, type PythonStagedSnapshot } from "./python-backup-client"
import type { PythonProject } from "./python-project-client"

export function PythonBackupPanel({ project, token, enabled, blocked = false, refreshVersion, onBusy }: {
  project: PythonProject; token: string; enabled: boolean; blocked?: boolean; refreshVersion: number; onBusy: (busy: boolean) => void
}) {
  const [rows, setRows] = useState<PythonSnapshot[] | null>(null)
  const [settledKey, setSettledKey] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [uncertain, setUncertain] = useState(false)
  const [stagingUnknown, setStagingUnknown] = useState(false)
  const [receipt, setReceipt] = useState<PythonStagedSnapshot | null>(null)
  const flight = useRef(false)
  const readKey = JSON.stringify([project.id, token, enabled, refreshVersion])
  const loading = enabled && settledKey !== readKey
  useEffect(() => {
    let current = true
    void Promise.resolve().then(async () => {
      if (!current) return
      setRows(null)
      setError("")
      setReceipt(null)
      if (!enabled) return
      const value = await readPythonSnapshots(project.id, token)
      if (current) { setRows(value); setUncertain(false) }
    }).catch(() => {
      if (current) setError("Snapshot inventory unavailable. Refresh before managing backups.")
    }).finally(() => { if (current) setSettledKey(readKey) })
    return () => { current = false }
  }, [project.id, token, enabled, readKey])
  const disabled = blocked || !enabled || busy || loading || rows === null || uncertain
  const run = async (action: "capture" | "verify" | "stage", selected?: PythonSnapshot) => {
    if (disabled || flight.current || (action === "stage" && stagingUnknown)) return
    flight.current = true
    setBusy(true)
    onBusy(true)
    setError("")
    setReceipt(null)
    try {
      if (action === "capture") {
        const { rows, created } = await capturePythonSnapshot(project, token)
        setRows(rows.map(row => row.snapshot === created.snapshot ? created : row))
      } else if (selected && action === "verify") {
        const checked = await verifyPythonSnapshot(project.id, selected, token)
        setRows(previous => previous?.map(row => row.snapshot === checked.snapshot ? checked : row) ?? null)
      } else if (selected && action === "stage") {
        setReceipt(await stagePythonSnapshot(project.id, selected, token))
      }
    } catch {
      setUncertain(true)
      if (action === "stage") setStagingUnknown(true)
      setError("Backup operation could not be confirmed. Refresh and inspect before continuing.")
    } finally {
      flight.current = false
      setBusy(false)
      onBusy(false)
    }
  }
  const visibleRows = enabled && !loading ? rows : null
  return <WorkspaceCard title="Legacy data snapshots" description="Data files only. For a full copy, use Project backups above. These snapshots stay on this device and cannot restore live data. Limits: 16 MiB per file, 32 MiB per snapshot.">
      {project.state === "not-provisioned" ? <p className="text-sm">Deploy the application before creating data snapshots.</p> :
        project.state === "running" ? <p className="text-sm">Stop the application before creating a snapshot.</p> :
        project.state === "unknown" && <p className="text-sm">Refresh to verify application state before creating a snapshot.</p>}
      <Button disabled={disabled || project.state !== "stopped" || !project.activeRelease}
        onClick={() => void run("capture")}>Create data snapshot</Button>
      {loading && <HostingLoading label="Reading snapshots…" panel />}
      {visibleRows?.length === 0 && <p className="text-sm text-muted-foreground">No data snapshots.</p>}
      {visibleRows?.map(row => <div key={row.snapshot} className="space-y-2 rounded-md border p-3">
        <p className="text-sm font-medium">{new Date(row.createdAt).toLocaleString()}</p>
        <p className="text-sm break-all">{row.release}</p>
        <p className="text-sm">{row.files} files · {formatBytes(row.bytes)}</p>
        <p className="text-sm">Byte integrity: {row.integrity === "byte-verified" ? "verified" : "not checked"} · Database consistency: not checked</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={disabled} onClick={() => void run("verify", row)}>Verify bytes</Button>
          <Button variant="outline" disabled={disabled || stagingUnknown}
            onClick={() => void run("stage", row)}>Stage restore copy</Button>
        </div>
      </div>)}
      {enabled && !loading && receipt && <p role="status" className="text-sm break-all">Detached restore copy verified: {receipt.staging}. Live data unchanged.</p>}
      {stagingUnknown && <p role="alert" className="text-sm text-destructive">A restore copy may already exist. Do not retry until its host storage has been reconciled.</p>}
      {busy && <p role="status" className="text-sm text-muted-foreground">Backup operation in progress…</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </WorkspaceCard>
}
