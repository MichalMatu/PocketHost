import { useEffect, useId, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { WorkspaceCard } from "@/components/project-workspace"
import { RefreshStatus } from "@/components/refresh-status"
import { inventoryTableHeadClass, inventoryTableCellClass } from "@/components/inventory-table"
import { formatBytes } from "@/lib/format-memory"
import { useHostingOwnerToken } from "../security/hosting-session"
import { useHostingToast } from "../use-hosting-toast"
import { captureProjectBackup, readProjectBackups, readProjectRestoreStatus, stageProjectBackup, ProjectBackupInventoryPressure,
  type ProjectBackup, type ProjectBackupInventory, type ProjectBackupTarget } from "./project-backup-client"
import type { LifecycleKind } from "./hosting-lifecycle-client"

const kinds = ["static", "node", "python"] as const
const labels = { static: "Static", node: "Node", python: "Python" }
const backupScope = {
  static: "Includes website files from saved releases and site settings. Does not include activity logs.",
  node: "Includes release source, project settings and managed data when present. Does not include installed dependencies or generated builds.",
  python: "Includes release source, project settings and configured data directories when present. Releases must be prepared again; database consistency is not checked.",
} satisfies Record<LifecycleKind, string>
type Target = ProjectBackupTarget & { archived?: boolean; captureAllowed: boolean }
type Props = { target?: Target; refreshVersion: number; disabled?: boolean; onBusy?: (busy: boolean) => void; runWrite?: (job: () => Promise<void>) => void }
type Inventory = Partial<Record<LifecycleKind, ProjectBackupInventory | null>>

type RestoreState = "in-flight" | "unconfirmed"
type RestoreTracking = Record<string, RestoreState>
type StagingReceipt = { projectId: string; snapshot: string; stagingId: string }
function restoreKey(kind: LifecycleKind, row: ProjectBackup) {
  return [kind, row.projectId, row.snapshot].join(":")
}

const captureStorageKey = (target: Target) => "pockethost.backup.pending:" + target.kind + ":" + target.id
function storedCapture(target?: Target) {
  try { return target ? sessionStorage.getItem(captureStorageKey(target)) === "true" : false }
  catch { return false }
}

export function ProjectBackupsPanel(props: Props) {
  const token = useHostingOwnerToken()
  const scope = JSON.stringify([token, props.target?.kind, props.target?.id, props.target?.archived])
  return <BackupScope key={scope} {...props} token={token} />
}

function BackupScope(props: Props & { token: string }) {
  // The inventory is replaced on Refresh. A lost restore receipt is not a new inventory.
  const [restoreTracking, setRestoreTracking] = useState<RestoreTracking>({})
  const [staged, setStaged] = useState<StagingReceipt | null>(null)
  const [capturePaused, setCapturePaused] = useState(() => storedCapture(props.target))
  const trackCapture = (paused: boolean) => {
    setCapturePaused(paused)
    if (!props.target) return
    try {
      const key = captureStorageKey(props.target)
      if (paused) sessionStorage.setItem(key, "true")
      else sessionStorage.removeItem(key)
    } catch { /* The mounted workspace still guards the current attempt. */ }
  }
  const trackRestore = (key: string, state?: RestoreState) => setRestoreTracking(previous => {
    const next = { ...previous }
    if (state) next[key] = state
    else delete next[key]
    return next
  })
  return <BackupSession key={props.refreshVersion} {...props} restoreTracking={restoreTracking}
    trackRestore={trackRestore} staged={staged} setStaged={setStaged}
    capturePaused={capturePaused} trackCapture={trackCapture} />
}

function BackupSession({ target, refreshVersion, disabled, onBusy, runWrite, token, restoreTracking, trackRestore, staged, setStaged, capturePaused, trackCapture }: Props & {
  token: string; restoreTracking: RestoreTracking; trackRestore: (key: string, state?: RestoreState) => void
  staged: StagingReceipt | null; setStaged: (receipt: StagingReceipt | null) => void
  capturePaused: boolean; trackCapture: (paused: boolean) => void
}) {
  const [inventory, setInventory] = useState<Inventory | null>(null)
  const [pressure, setPressure] = useState<LifecycleKind[]>([])
  const [busy, setBusy] = useState(false)
  const [captureReviewed, setCaptureReviewed] = useState(false)
  const flight = useRef(false)
  const checkFlight = useRef<AbortController | null>(null)
  const [checking, setChecking] = useState(false)
  const [checkMessage, setCheckMessage] = useState("")
  useEffect(() => () => checkFlight.current?.abort(), [])
  const active = useRef(false)
  const notify = useHostingToast("success")
  const scopeId = useId()
  const stagingHintId = useId()
  const restoreWarningId = useId()
  const kind = target?.kind
  const id = target?.id
  useEffect(() => {
    active.current = true
    const controller = new AbortController()
    const requested = kind ? [kind] : kinds
    void Promise.allSettled(requested.map(item => readProjectBackups(item, token, id, controller.signal))).then(results => {
      if (controller.signal.aborted) return
      const next: Inventory = {}
      const pressured: LifecycleKind[] = []
      results.forEach((result, index) => {
        next[requested[index]!] = result.status === "fulfilled" ? result.value : null
        if (result.status === "rejected" && result.reason instanceof ProjectBackupInventoryPressure)
          pressured.push(requested[index]!)
      })
      setPressure(pressured)
      setInventory(next)
    })
    return () => { active.current = false; controller.abort() }
  }, [kind, id, token, refreshVersion])

  const rows = kinds.flatMap(item => (inventory?.[item]?.snapshots ?? []).map(row => ({ kind: item, row })))
  rows.sort((a, b) => b.row.time.localeCompare(a.row.time))
  const failed = kinds.filter(item => inventory?.[item] === null)
  const unavailable = failed.filter(item => !pressure.includes(item))
  const blocked = disabled || busy || checking || inventory === null
  const targetInventory = target ? inventory?.[target.kind] : undefined
  const captureHint = !target || blocked || !targetInventory ? "" :
    !targetInventory.enabled ? "Backup storage is unavailable on this device." :
    !target.captureAllowed ? "Stop the project before creating a backup. If its status is unknown, refresh first." : ""

  const run = (item: LifecycleKind, selected?: ProjectBackup) => {
    if (blocked || flight.current || checkFlight.current || !inventory?.[item]?.enabled || selected?.quality === "incomplete") return
    const key = selected ? restoreKey(item, selected) : null
    if (key && restoreTracking[key]) return
    const current = selected ? { kind: item, id: selected.projectId } : target
    if (!current || (!selected && (!target?.captureAllowed || capturePaused)) ||
        (selected && !inventory[item]?.snapshots.some(row => row.snapshot === selected.snapshot && row.projectId === selected.projectId))) return
    const job = async () => {
      flight.current = true
      setBusy(true)
      setStaged(null)
      onBusy?.(true)
      try {
        if (selected && key) {
          trackRestore(key, "in-flight")
          const receipt = await stageProjectBackup(current, selected, token)
          trackRestore(key)
          setStaged(receipt)
        } else {
          setCaptureReviewed(false)
          trackCapture(true)
          const next = await captureProjectBackup(current, target?.archived === true, token)
          trackCapture(false)
          if (active.current) {
            setInventory(previous => ({ ...previous, [item]: next }))
            notify("Project backup created.")
          }
        }
      } catch {
        if (key) trackRestore(key, "unconfirmed")
        // An unconfirmed capture deliberately stays paused after refresh or navigation.
      } finally {
        flight.current = false
        if (active.current) setBusy(false)
        onBusy?.(false)
      }
    }
    if (runWrite) runWrite(job)
    else void job()
  }

  const reviewCapture = async () => {
    if (!target || !capturePaused || busy || disabled || flight.current || checkFlight.current) return
    const controller = new AbortController()
    checkFlight.current = controller
    setChecking(true); setCheckMessage(""); setCaptureReviewed(false)
    try {
      const current = await readProjectBackups(target.kind, token, target.id, controller.signal)
      if (controller.signal.aborted) return
      setInventory(previous => ({ ...previous, [target.kind]: current }))
      setCaptureReviewed(current.enabled)
      setCheckMessage("Saved backups refreshed. Review the list before allowing another backup.")
    } catch {
      if (!controller.signal.aborted) setCheckMessage("Could not read saved backups. Creating another backup remains paused.")
    } finally {
      if (checkFlight.current === controller) checkFlight.current = null
      if (!controller.signal.aborted) setChecking(false)
    }
  }

  const checkStaging = async (item: LifecycleKind, selected: ProjectBackup) => {
    const key = restoreKey(item, selected)
    if (busy || disabled || flight.current || checkFlight.current || restoreTracking[key] !== "unconfirmed") return
    const controller = new AbortController()
    checkFlight.current = controller
    setChecking(true); setCheckMessage("")
    try {
      const result = await readProjectRestoreStatus({ kind: item, id: selected.projectId }, selected, token, controller.signal)
      if (controller.signal.aborted) return
      if (result.state === "verified") {
        setStaged(result)
        trackRestore(key)
      } else setCheckMessage("No verified staging receipt. Restore remains paused.")
    } catch {
      if (!controller.signal.aborted) setCheckMessage("Could not check the staging receipt. Restore remains paused.")
    } finally {
      if (checkFlight.current === controller) checkFlight.current = null
      if (!controller.signal.aborted) setChecking(false)
    }
  }

  const restoreUnconfirmed = Object.values(restoreTracking).includes("unconfirmed")
  const restoreInFlight = Object.values(restoreTracking).includes("in-flight")
  return <WorkspaceCard title={target ? "Project backups" : "Full project backups"}
    description="Local Restic backups. Logical size is not disk usage."
    action={target && <Button disabled={blocked || capturePaused || !target.captureAllowed || !inventory?.[target.kind]?.enabled}
      aria-describedby={scopeId} onClick={() => void run(target.kind)}>Create backup</Button>}>
    {target && <p id={scopeId} className="text-sm text-muted-foreground">{backupScope[target.kind]}</p>}
    <p id={stagingHintId} className="text-sm text-muted-foreground">Restore to staging creates a separate copy. It does not replace live data or start the project.</p>
    <RefreshStatus pending={inventory === null} pageRead>
      {inventory === null ? "Reading project backups…" : busy ? "Backup operation in progress…" :
        rows.length ? rows.length + " snapshots" : failed.length ? "Backup inventory incomplete" : "No project backups"}
    </RefreshStatus>
    {restoreUnconfirmed && <p id={restoreWarningId} role="alert" className="text-sm text-destructive">
      Restore to staging could not be confirmed. Use Check staging to read the receipt without starting another restore.
    </p>}
    {checkMessage && <p role="status" className="text-sm">{checkMessage}</p>}
    {restoreInFlight && !busy && <p role="status" className="text-sm">Waiting for restore confirmation…</p>}
    {staged && <div role="status" aria-label="Verified restore copy" className="space-y-1 rounded-md border p-3 text-sm">
      <p className="font-medium">Restore copy verified in staging. Live data unchanged.</p>
      <p className="break-all text-muted-foreground">Project: {staged.projectId} · Snapshot: {staged.snapshot.slice(0, 12)}</p>
      <p className="break-all text-muted-foreground">Staging ID: <code>{staged.stagingId}</code></p>
    </div>}
    {target && capturePaused && !busy && <div className="space-y-2">
      <p role="alert" className="text-sm text-destructive">Backup creation could not be confirmed. Checking saved backups does not create another copy.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={disabled || checking} onClick={() => void reviewCapture()}>Check saved backups</Button>
        {captureReviewed && <Button variant="outline" disabled={disabled || checking} onClick={() => {
          trackCapture(false); setCaptureReviewed(false); setCheckMessage("")
        }}>Allow a new backup</Button>}
      </div>
    </div>}
    {captureHint && <p className="text-sm text-muted-foreground">{captureHint}</p>}
    {rows.length > 0 && <div className="overflow-auto rounded-md border">
      <table aria-label="Project backups" className="w-full text-sm">
        <thead className={inventoryTableHeadClass}><tr>
          {!target && <><th scope="col" className={inventoryTableCellClass}>Project ID</th><th scope="col" className={inventoryTableCellClass}>Type</th></>}
          <th scope="col" className={inventoryTableCellClass}>Snapshot</th>
          <th scope="col" className={inventoryTableCellClass}>Logical size</th>
          <th scope="col" className={inventoryTableCellClass}><span className="sr-only">Actions</span></th>
        </tr></thead>
        <tbody>{rows.map(({ kind: item, row }) => {
          const state = restoreTracking[restoreKey(item, row)]
          return <tr key={item + ":" + row.snapshot} className="border-b last:border-b-0">
          {!target && <><td className="px-3 py-2 break-all">{row.projectId}</td><td className="px-3 py-2">{labels[item]}</td></>}
          <td className="px-3 py-2"><div>{new Date(row.time).toLocaleString()}</div>
            <div className="text-xs text-muted-foreground" title={row.snapshot}>{row.snapshot.slice(0, 12)}</div></td>
          <td className="px-3 py-2">{row.logicalBytes === undefined ? "—" : formatBytes(row.logicalBytes)}</td>
          <td className="px-2 py-1 text-right">{row.quality === "incomplete"
            ? <span className="text-sm text-destructive">Incomplete backup</span>
            : state === "unconfirmed" ? <Button variant="outline" disabled={disabled || busy || checking}
            aria-label={"Check staging for " + row.snapshot.slice(0, 12)} aria-describedby={restoreWarningId} onClick={() => void checkStaging(item, row)}>Check staging</Button> : <Button variant="outline" disabled={blocked || !inventory?.[item]?.enabled || !!state}
            aria-label={"Restore snapshot " + row.snapshot.slice(0, 12) + " to staging"}
            aria-describedby={stagingHintId}
            onClick={() => void run(item, row)}>Restore to staging</Button>}</td>
        </tr>
        })}</tbody>
      </table>
    </div>}
    {pressure.length > 0 && <p role="alert" className="text-sm text-destructive">{pressure.map(item => labels[item]).join(", ")} backup inventory exceeds the overview limit. Open a project's Backups to inspect its saved snapshots.</p>}
    {unavailable.length > 0 && <p role="alert" className="text-sm text-destructive">{unavailable.map(item => labels[item]).join(", ")} backup inventory unavailable.</p>}
  </WorkspaceCard>
}
