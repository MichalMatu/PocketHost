import { WorkspaceCard } from "@/components/project-workspace"
import * as React from "react"
import { Button } from "@/components/ui/button"
import { RefreshStatus } from "@/components/refresh-status"

const api = "/api/v1/node-projects"
type Snapshot = { id: string; time: string }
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
    typeof item.time === "string" && item.time.length <= 60))
    throw new Error("Invalid Node Restic snapshot inventory")
  return value as Snapshot[]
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
  const [selectedSnapshot, setSelectedSnapshot] = React.useState("")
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
  const canMutate = catalogReady && ownerAuthorized && repositoryReady && backupsEnabled && !autoPending && !autoReadError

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
    setSelectedSnapshot("")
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
      // Keep the previous display only; approval and mutation eligibility are revoked.
      setBackupApproved(false)
      setSelectedSnapshot("")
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
              setSelectedSnapshot("")
              setBackupApproved(false)
              const response = await guardedGetJson(api + "/backup/snapshots")
              setBackupSnapshots(readSnapshots(response.snapshots))
              onMessage("Owned Node snapshots refreshed.")
            })}>List Node snapshots</Button>}
          <Button disabled={busy || !canMutate || !backupApproved}
            onClick={() => action(async () => {
              setBackupApproved(false)
              setBackupSnapshots([])
              setSelectedSnapshot("")
              const result = await guardedGetJson(api + "/backup/create", "POST", { approved: true })
              if (result.backupCreated !== true || typeof result.snapshot !== "string" ||
                  !/^[a-f0-9]{64}$/.test(result.snapshot))
                throw new Error("Backup result unconfirmed. Inspect snapshots before retrying.")
              const inventory = await guardedGetJson(api + "/backup/snapshots")
              const snapshots = readSnapshots(inventory.snapshots)
              if (!snapshots.some(item => item.id === result.snapshot))
                throw new Error("Snapshot not found. Inspect before retrying.")
              setBackupSnapshots(snapshots)
              setSelectedSnapshot(result.snapshot)
              onMessage("Verified encrypted Node backup " + result.snapshot.slice(0, 12) + ".")
            })}>Create Node backup</Button>
        </div>
        {autoInspect && repositoryReady && ownerAuthorized && !autoReadError &&
          <p role="status" className="text-sm text-muted-foreground">{backupSnapshots.length} {autoPending ? "previous" : "verified"} snapshot entries</p>}
        <label className="grid gap-1 text-sm">Node snapshot
          <select aria-label="Node snapshot" className="w-full rounded-md border bg-background p-2"
            disabled={busy || !catalogReady || !ownerAuthorized || !repositoryReady || autoPending || Boolean(autoReadError)} value={selectedSnapshot}
            onChange={event => setSelectedSnapshot(event.target.value)}>
            <option value="">Select a verified snapshot</option>
            {backupSnapshots.map(item => <option key={item.id} value={item.id}>
              {item.time} · {item.id.slice(0, 12)}
            </option>)}
          </select>
        </label>
        <Button variant="outline" disabled={busy || !canMutate || !backupApproved ||
            !backupSnapshots.some(item => item.id === selectedSnapshot)}
          onClick={() => action(async () => {
            const snapshot = selectedSnapshot
            setBackupApproved(false)
            setSelectedSnapshot("")
            const result = await guardedGetJson(api + "/backup/restore", "POST", { approved: true, snapshot })
            if (result.restoredToStaging !== true ||
                typeof result.verifiedProjects !== "number" ||
                !Number.isSafeInteger(result.verifiedProjects) ||
                result.verifiedProjects < 1 || result.verifiedProjects > 8)
              throw new Error("Staging restore unconfirmed. Inspect before retrying.")
            onMessage("Verified " + result.verifiedProjects +
              " projects in private restore staging; no live data replaced.")
          })}>Restore Node snapshot to staging</Button>
        <Button variant="outline" disabled={busy || !canMutate || !backupApproved ||
            !backupSnapshots.some(item => item.id === selectedSnapshot)}
          onClick={() => action(async () => {
            const snapshot = selectedSnapshot
            setBackupApproved(false)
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
          })}>Export Node snapshot</Button>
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
