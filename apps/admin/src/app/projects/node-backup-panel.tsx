import { WorkspaceCard } from "@/components/project-workspace"
import * as React from "react"
import { Button } from "@/components/ui/button"
import { RefreshStatus } from "@/components/refresh-status"
import { inventoryTableHeadClass, inventoryTableCellClass } from "@/components/inventory-table"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { MoreHorizontalIcon } from "lucide-react"

const api = "/api/v1/node-projects"
type Snapshot = { id: string; time: string; logicalBytes?: number }
type BackupStatus = { initialized: boolean; repositoryPresent: boolean; keyPresent: boolean }
type Props = {
  standalone?: boolean
  autoInspect?: boolean
  refreshVersion?: number
  back?: React.ReactNode
  feedback?: React.ReactNode
  catalogReady: boolean
  ownerAuthorized: boolean
  busy: boolean
  getJson: (url: string, method?: "POST", body?: unknown) => Promise<Record<string, unknown>>
  action: (fn: () => Promise<void>) => void
  onMessage: (message: string) => void
}

function readSnapshots(value: unknown): Snapshot[] {
  if (!Array.isArray(value) || value.length > 40 || !value.every(item =>
    item && typeof item === "object" && !Array.isArray(item) &&
    typeof item.id === "string" && /^[a-f0-9]{64}$/.test(item.id) &&
    typeof item.time === "string" && item.time.length <= 60 &&
    (item.logicalBytes === undefined || (typeof item.logicalBytes === "number" &&
      Number.isSafeInteger(item.logicalBytes) && item.logicalBytes >= 0))))
    throw new Error("Invalid Node Restic snapshot inventory")
  return value as Snapshot[]
}

function logicalSize(bytes?: number): string {
  if (bytes === undefined) return "—"
  if (bytes < 1024) return bytes + " B"
  if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + " KiB"
  if (bytes < 1024 ** 3) return (bytes / 1024 ** 2).toFixed(1) + " MiB"
  return (bytes / 1024 ** 3).toFixed(1) + " GiB"
}

function snapshotDate(time: string): string {
  const date = new Date(time)
  return Number.isNaN(date.getTime()) ? time : date.toLocaleString(undefined, {
    dateStyle: "short", timeStyle: "short",
  })
}

export function NodeBackupPanel(props: Props) {
  // Catalog or owner changes invalidate the entire inspected session, including
  // approval and selected snapshots, even when the caller does not remount us.
  return <NodeBackupSession key={String(props.catalogReady) + ":" + String(props.ownerAuthorized)} {...props} />
}

function NodeBackupSession({
  catalogReady, ownerAuthorized, busy, getJson, action, onMessage, standalone, back, feedback, autoInspect = false, refreshVersion = 0,
}: Props) {
  const [autoReading, setAutoReading] = React.useState(autoInspect && catalogReady)
  const [completedVersion, setCompletedVersion] = React.useState<number | null>(null)
  const autoPending = autoInspect && catalogReady && (autoReading || completedVersion !== refreshVersion)
  const [autoReadError, setAutoReadError] = React.useState<string | null>(null)
  const [backupStatus, setBackupStatus] = React.useState<BackupStatus | null>(null)
  const [backupsEnabled, setBackupsEnabled] = React.useState(false)
  const [backupApproved, setBackupApproved] = React.useState(false)
  const [backupSnapshots, setBackupSnapshots] = React.useState<Snapshot[]>([])
  const [activeMenu, setActiveMenu] = React.useState<string | null>(null)
  const [inventoryUnknown, setInventoryUnknown] = React.useState(false)
  const ownerSessionVersion = React.useRef(0)

  const activeSession = React.useRef(true)
  React.useEffect(() => {
    activeSession.current = true
    return () => {
      activeSession.current = false
      ownerSessionVersion.current += 1
    }
  }, [])

  const repositoryReady = backupStatus?.initialized === true &&
    backupStatus.repositoryPresent && backupStatus.keyPresent
  const canMutate = catalogReady && ownerAuthorized && repositoryReady && backupsEnabled && !autoPending && !autoReadError && !inventoryUnknown

  const guardedGetJson = React.useCallback<Props["getJson"]>(async (url, method, body) => {
    if (!activeSession.current) throw new Error("Owner session changed. Inspect backups again.")
    const version = ownerSessionVersion.current
    const result = await getJson(url, method, body)
    if (!activeSession.current || version !== ownerSessionVersion.current) {
      throw new Error("Owner session changed. Inspect backups again.")
    }
    return result
  }, [getJson])

  const readStatus = React.useCallback(async () => {
    const report = await guardedGetJson(api + "/backup")
    const value = report.backup as Record<string, unknown> | undefined
    if (!value || typeof value.initialized !== "boolean" ||
        typeof value.repositoryPresent !== "boolean" ||
        typeof value.keyPresent !== "boolean" ||
        typeof report.backupsEnabled !== "boolean")
      throw new Error("Invalid Node Restic state")
    return { status: { initialized: value.initialized,
      repositoryPresent: value.repositoryPresent, keyPresent: value.keyPresent },
      enabled: report.backupsEnabled }
  }, [guardedGetJson])

  const inspect = React.useCallback(async () => {
    setBackupStatus(null)
    setBackupsEnabled(false)
    setBackupApproved(false)
    setBackupSnapshots([])
    setActiveMenu(null)
    setInventoryUnknown(false)
    const report = await readStatus()
    setBackupStatus(report.status)
    setBackupsEnabled(report.enabled)
    onMessage("Owned Node Restic repository inspected without running backup.")
  }, [readStatus, onMessage])

  React.useEffect(() => {
    if (!autoInspect || !catalogReady) return
    let current = true
    void Promise.resolve().then(async () => {
      if (!current) return
      setAutoReading(true)
      setAutoReadError(null)
      setInventoryUnknown(false)
      // Keep the previous display only; approval and mutation eligibility are revoked.
      setBackupApproved(false)
      setActiveMenu(null)
      const report = await readStatus()
      if (!current) return
      const ready = report.status.initialized && report.status.repositoryPresent && report.status.keyPresent
      const snapshots = ready && ownerAuthorized
        ? readSnapshots((await guardedGetJson(api + "/backup/snapshots")).snapshots) : []
      if (!current) return
      setBackupStatus(report.status)
      setBackupsEnabled(report.enabled)
      setBackupSnapshots(snapshots)
    }).catch(() => {
      if (current) {
        setBackupStatus(null)
        setBackupsEnabled(false)
        setBackupSnapshots([])
        setAutoReadError("Node backup inventory unavailable. Use Refresh to retry.")
      }
    }).finally(() => {
      if (current) { setCompletedVersion(refreshVersion); setAutoReading(false) }
    })
    return () => { current = false }
  }, [autoInspect, catalogReady, ownerAuthorized, refreshVersion, readStatus, guardedGetJson])

  const snapshotAction = (operation: "export" | "restore" | "delete", item: Snapshot) => {
    if (busy || !canMutate || !backupSnapshots.some(snapshot => snapshot.id === item.id)) return
    if (operation === "delete") {
      const warning = backupSnapshots.length === 1 ? " This is the last listed snapshot." : ""
      if (!window.confirm("Permanently delete Node snapshot " + item.id.slice(0, 12) +
        " (" + snapshotDate(item.time) + ")? Unused repository data will be pruned." + warning)) return
    } else if (!backupApproved) return
    setBackupApproved(false)
    setActiveMenu(null)
    action(async () => {
      const snapshot = item.id
      if (operation === "delete") {
        // A failed prune or lost response may follow a completed forget. Require a fresh read.
        setInventoryUnknown(true)
        const receipt = await guardedGetJson(api + "/backup/delete", "POST", { approved: true, snapshot })
        if (receipt.snapshotDeleted !== true || receipt.snapshot !== snapshot)
          throw new Error("Deletion unconfirmed. Refresh snapshots before retrying.")
        const inventory = readSnapshots((await guardedGetJson(api + "/backup/snapshots")).snapshots)
        if (inventory.some(entry => entry.id === snapshot))
          throw new Error("Snapshot still listed. Refresh before retrying.")
        setBackupSnapshots(inventory)
        setInventoryUnknown(false)
        onMessage("Node snapshot deleted.")
      } else if (operation === "restore") {
        const result = await guardedGetJson(api + "/backup/restore", "POST", { approved: true, snapshot })
        if (result.restoredToStaging !== true ||
            typeof result.verifiedProjects !== "number" ||
            !Number.isSafeInteger(result.verifiedProjects) ||
            result.verifiedProjects < 1 || result.verifiedProjects > 8)
          throw new Error("Staging restore unconfirmed. Inspect before retrying.")
        onMessage("Verified " + result.verifiedProjects +
          " projects in private restore staging; no live data replaced.")
      } else {
        const receipt = await guardedGetJson(api + "/backup/export", "POST", { approved: true, snapshot })
        if (receipt.backupExported !== true || receipt.snapshot !== snapshot ||
            typeof receipt.copiedSnapshot !== "string" || !/^[a-f0-9]{64}$/.test(receipt.copiedSnapshot) ||
            typeof receipt.name !== "string" || typeof receipt.sha256 !== "string" ||
            !/^[a-f0-9]{64}$/.test(receipt.sha256) ||
            !/^node-backup-[a-f0-9-]{36}-[a-f0-9]{64}\.tar$/.test(receipt.name) ||
            !receipt.name.endsWith("-" + receipt.sha256 + ".tar") ||
            typeof receipt.bytes !== "number" || !Number.isSafeInteger(receipt.bytes) || receipt.bytes <= 0)
          throw new Error("Export result unconfirmed. Inspect File Manager before retrying.")
        onMessage("Verified local archive saved in File Manager / Termux Home / PocketHost-Backups.")
      }
    })
  }

  const content = <>
      <p className="text-xs text-muted-foreground">
        Backup of all PocketHost-owned Node projects. Restore to isolated staging only.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {!autoInspect && <Button variant="outline" disabled={busy || !catalogReady}
          onClick={() => action(async () => { await inspect() })}>Inspect Node backups</Button>}
        {autoInspect && <RefreshStatus pageRead pending={autoPending}>
          {!catalogReady ? "Node project inventory not available yet." :
            autoPending ? <span className="sr-only">Reading Node backup inventory…</span> : autoReadError ?? "Node backup inventory checked."}
        </RefreshStatus>}
        {backupStatus && <p role="status" aria-label="Node backup state" className="text-sm">
          Restic: {backupStatus.initialized && backupStatus.repositoryPresent && backupStatus.keyPresent
            ? "ready" : "not ready"}. Mutations: {autoPending ? "paused during refresh" : backupsEnabled ? "owner-gated" : "disabled"}.
        </p>}
      </div>
      {backupStatus && <>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 shrink-0" aria-label="Approve Node Restic operation"
            disabled={busy || !canMutate}
            checked={backupApproved && !autoPending} onChange={event => setBackupApproved(event.target.checked)} />
          I authorize one backup, local export or staging-only restore of my PocketHost Node project data.
        </label>
        <div className="flex flex-wrap gap-2">
          {!autoInspect && <Button variant="outline" disabled={busy || !catalogReady || !ownerAuthorized || !repositoryReady}
            onClick={() => action(async () => {
              setBackupSnapshots([])
              setActiveMenu(null)
              setBackupApproved(false)
              const response = await guardedGetJson(api + "/backup/snapshots")
              setBackupSnapshots(readSnapshots(response.snapshots))
              setInventoryUnknown(false)
              onMessage("Owned Node snapshots refreshed.")
            })}>List Node snapshots</Button>}
          <Button disabled={busy || !canMutate || !backupApproved}
            onClick={() => action(async () => {
              setBackupApproved(false)
              setBackupSnapshots([])
              setActiveMenu(null)
              const result = await guardedGetJson(api + "/backup/create", "POST", { approved: true })
              if (result.backupCreated !== true || typeof result.snapshot !== "string" ||
                  !/^[a-f0-9]{64}$/.test(result.snapshot))
                throw new Error("Backup result unconfirmed. Inspect snapshots before retrying.")
              const inventory = await guardedGetJson(api + "/backup/snapshots")
              const snapshots = readSnapshots(inventory.snapshots)
              if (!snapshots.some(item => item.id === result.snapshot))
                throw new Error("Snapshot not found. Inspect before retrying.")
              setBackupSnapshots(snapshots)
              setInventoryUnknown(false)
              onMessage("Verified encrypted Node backup " + result.snapshot.slice(0, 12) + ".")
            })}>Create Node backup</Button>
        </div>
        {autoInspect && repositoryReady && ownerAuthorized && !autoReadError &&
          <p role="status" className="text-sm text-muted-foreground">{backupSnapshots.length} {autoPending ? "previous" : "verified"} snapshot entries</p>}
        {repositoryReady && ownerAuthorized && <>
          {inventoryUnknown && <p role="status" className="text-sm text-muted-foreground">
            Snapshot inventory unconfirmed. Refresh before further operations.
          </p>}
          <div className="max-h-96 overflow-auto rounded-md border">
            <table aria-label="Node snapshots" className="w-full text-sm">
              <thead className={inventoryTableHeadClass}>
                <tr>
                  <th scope="col" className={inventoryTableCellClass}>Snapshot</th>
                  <th scope="col" className={inventoryTableCellClass} title="Logical data size, not disk usage">Data size</th>
                  <th scope="col" className={inventoryTableCellClass}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {backupSnapshots.map(item => <tr key={item.id} className="border-b last:border-b-0">
                  <td className="px-3 py-2">
                    <div className="break-words" title={item.time}>{snapshotDate(item.time)}</div>
                    <div className="text-xs text-muted-foreground">{item.id.slice(0, 12)}</div>
                  </td>
                  <td className="px-3 py-2">{logicalSize(item.logicalBytes)}</td>
                  <td className="px-2 py-1 text-right">
                    <DropdownMenu open={activeMenu === item.id && !autoPending && !busy}
                      onOpenChange={open => setActiveMenu(open ? item.id : null)}>
                      <DropdownMenuTrigger type="button" disabled={busy || !canMutate}
                        aria-label={"Actions for snapshot " + item.id.slice(0, 12)}
                        className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50">
                        <MoreHorizontalIcon className="size-4" aria-hidden="true" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem disabled={!backupApproved} onClick={() => snapshotAction("export", item)}>Export</DropdownMenuItem>
                        <DropdownMenuItem disabled={!backupApproved} onClick={() => snapshotAction("restore", item)}>Restore to staging</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onClick={() => snapshotAction("delete", item)}>Delete snapshot</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>)}
              </tbody>
            </table>
            {!backupSnapshots.length && <p className="p-3 text-sm text-muted-foreground">No listed Node snapshots.</p>}
          </div>
        </>}
        {!backupsEnabled && <p className="text-xs text-muted-foreground">
          Node backup mutations require a separate enabled DEV feature flag.
        </p>}
        <p className="text-xs text-muted-foreground">
          Local Node backup only, not a full Termux or off-device backup. Use the owner token only on trusted LAN.
        </p>
      </>}
  </>
  if (standalone) return <WorkspaceCard title="Scoped Node project backups" description="Encrypted Restic" action={back}>
    {feedback}{content}
  </WorkspaceCard>
  return <details data-testid="node-backup-panel" className="rounded-xl border bg-card text-card-foreground">
    <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Scoped Node project backups
      <span className="ml-2 text-xs font-normal text-muted-foreground">Encrypted Restic · advanced</span>
    </summary>
    <div className="space-y-3 border-t px-4 py-4">{content}</div>
  </details>
}
