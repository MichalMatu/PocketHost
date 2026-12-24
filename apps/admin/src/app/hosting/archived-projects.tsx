import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { MoreHorizontalIcon } from "lucide-react"
import { useHref } from "react-router-dom"
import { buttonVariants } from "@/components/ui/button"
import { siteDetailPath } from "../sites/site-route"
import { pythonProjectPath } from "../projects/python/python-route"
import { WorkspaceCard } from "@/components/project-workspace"
import { Input } from "@/components/ui/input"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { inventoryTableHeadClass, inventoryTableCellClass } from "@/components/inventory-table"
import { RefreshStatus } from "@/components/refresh-status"
import { useActionConfirmation } from "@/components/action-confirmation"
import { formatBytes } from "@/lib/format-memory"
import { useHostingOwnerToken } from "../security/hosting-session"
import { useHostingToast } from "../use-hosting-toast"
import { captureProjectBackup } from "./project-backup-client"
import { deleteHostingProject, reviewProjectDeletion, type LifecycleKind, type LifecycleTarget } from "./hosting-lifecycle-client"
import { archiveKinds, readArchivedProjects, reviewArchiveRestore, restoreArchivedProject, verifyArchivedOutcome, verifyActiveArchiveTarget, type ArchivedProject } from "./hosting-archive-client"

type Inventory = Partial<Record<LifecycleKind, ArchivedProject[] | null>>
type Sample = { token: string; refreshVersion: number; inventory: Inventory }
type RestoreScope = { token: string; linkedProjectId?: string | null }
type RestoreAttempt = { scope: RestoreScope; target: LifecycleTarget; createdAt: string | null; version: number }
type RestoreResult = { attempt: RestoreAttempt; state: "active" | "archived" | "unverified"; version: number }

function restoredPath({ kind, id }: LifecycleTarget) {
  return kind === "static" ? siteDetailPath(id) :
    kind === "python" ? pythonProjectPath(id, "overview") : "/projects/" + encodeURIComponent(id)
}

const labels = { static: "Static", node: "Node", python: "Python" }

export function ArchivedProjects({ refreshVersion, linkedProjectId, disabled = false, onBusy }: {
  refreshVersion: number; linkedProjectId?: string | null; disabled?: boolean; onBusy?: (busy: boolean) => void
}) {
  const token = useHostingOwnerToken()
  const restoreScope = useMemo(() => ({ token, linkedProjectId }), [token, linkedProjectId])
  const recovery = useRef<RestoreAttempt | null>(null)
  const [restored, setRestored] = useState<RestoreResult | null>(null)
  const restoreResult = restored?.attempt.scope === restoreScope ? restored : null
  const restoredHref = useHref(restoreResult ? restoredPath(restoreResult.attempt.target) : ".")
  const [sample, setSample] = useState<Sample | null>(null)
  const [busy, setBusy] = useState(false)
  const [search, setSearch] = useState("")
  const [error, setError] = useState("")
  const flight = useRef(false)
  const current = useRef<AbortController | null>(null)
  const notify = useHostingToast("success")
  const sameOwner = sample?.token === token
  const inventory = sameOwner ? sample.inventory : {}
  const pending = !sameOwner || sample.refreshVersion !== refreshVersion
  const rows = archiveKinds.flatMap(kind => inventory[kind] ?? [])
  const linkedKind = archiveKinds.find(kind => new RegExp("^" +
    (kind === "static" ? "site" : kind) + "-[a-f0-9]{32}$").test(linkedProjectId ?? ""))
  const linked = !pending && linkedKind ? rows.find(row => row.kind === linkedKind && row.id === linkedProjectId) : undefined
  const orderedRows = linked ? [linked, ...rows.filter(row => row !== linked)] : rows
  const terms = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const visibleRows = terms.length ? orderedRows.filter(row => {
    const searchable = [row.name, row.id, labels[row.kind]].join(" ").toLocaleLowerCase()
    return terms.every(term => searchable.includes(term))
  }) : orderedRows
  const ready = !pending && !disabled && !error
  const scope = JSON.stringify([token, refreshVersion, inventory])
  const confirm = useActionConfirmation(scope, ready)
  useLayoutEffect(() => {
    const controller = new AbortController()
    current.current = controller
    return () => { controller.abort(); current.current = null }
  }, [scope, ready, restoreScope])

  useLayoutEffect(() => () => { recovery.current = null }, [restoreScope])
  useEffect(() => {
    const controller = new AbortController()
    void Promise.allSettled(archiveKinds.map(kind => readArchivedProjects(kind, token, controller.signal))).then(async results => {
      if (controller.signal.aborted) return
      const next: Inventory = {}
      results.forEach((result, index) => {
        next[archiveKinds[index]!] = result.status === "fulfilled" ? result.value : null
      })
      setSample({ token, refreshVersion, inventory: next })
      setError("")
      const attempt = recovery.current
      if (!attempt || attempt.scope !== restoreScope || attempt.version === refreshVersion) return
      const archives = next[attempt.target.kind]
      const retained = archives?.find(row => row.id === attempt.target.id)
      let state: RestoreResult["state"] = "unverified"
      if (retained) {
        if (retained.name === attempt.target.name && retained.createdAt === attempt.createdAt &&
            retained.state === "retained") state = "archived"
      } else if (archives) {
        try {
          await verifyActiveArchiveTarget(attempt.target, token, controller.signal)
          state = "active"
        } catch { /* An empty archive list alone is not evidence of restoration. */ }
      }
      if (!controller.signal.aborted && recovery.current === attempt) {
        if (state !== "unverified") recovery.current = null
        setRestored({ attempt, state, version: refreshVersion })
      }
    })
    return () => controller.abort()
  }, [token, refreshVersion, restoreScope])

  const run = async (row: ArchivedProject, operation: "restore" | "delete" | "backup") => {
    const admission = current.current
    if (!ready || !admission || flight.current || !row.name || row.state !== "retained") return
    if (recovery.current?.scope === restoreScope) return
    const target = { kind: row.kind, id: row.id, name: row.name }
    flight.current = true
    setBusy(true); onBusy?.(true)
    let submitted = false
    try {
      if (operation === "backup") {
        if (admission.signal.aborted) return
        submitted = true
        await captureProjectBackup(target, true, token)
        if (!admission.signal.aborted) notify("Archived project backup created.")
        return
      }
      if (operation === "restore") {
        const revision = await reviewArchiveRestore(target, token, admission.signal)
        if (admission.signal.aborted || !await confirm.confirm({ title: "Restore project",
          description: "Restore " + target.name + " to Hosting without starting or publishing it?", confirmLabel: "Restore",
        }) || admission.signal.aborted) return
        submitted = true
        await restoreArchivedProject(target, revision, token)
      } else {
        const review = await reviewProjectDeletion(target, token, admission.signal)
        if (admission.signal.aborted || !await confirm.confirm({ title: "Delete project permanently",
          description: "Delete " + target.name + " and its archived files, versions, data and logs (" +
            formatBytes(review.bytes) + ")? Independent backups are retained.",
          confirmLabel: "Delete permanently", expectedText: target.name, destructive: true,
        }) || admission.signal.aborted) return
        submitted = true
        await deleteHostingProject(target, review, token)
      }
      const remaining = await verifyArchivedOutcome(target, token, operation === "restore")
      if (!admission.signal.aborted) {
        setSample(previous => previous?.token === token && previous.refreshVersion === refreshVersion
          ? { ...previous, inventory: { ...previous.inventory, [target.kind]: remaining } } : previous)
        if (operation === "restore") {
          setRestored({ attempt: { scope: restoreScope, target, createdAt: row.createdAt, version: refreshVersion },
            state: "active", version: refreshVersion })
        } else notify("Archived project permanently deleted.")
      }
    } catch (cause) {
      if (!admission.signal.aborted) {
        if (submitted && operation === "restore") {
          const attempt = { scope: restoreScope, target, createdAt: row.createdAt, version: refreshVersion }
          recovery.current = attempt
          setRestored({ attempt, state: "unverified", version: refreshVersion })
        } else if (submitted) setError(cause instanceof Error ? cause.message : "Archive operation unconfirmed. Refresh before continuing.")
        else notify(cause instanceof Error ? cause.message : "Archive review unavailable.", "warning")
      }
    } finally { flight.current = false; setBusy(false); onBusy?.(false) }
  }
  const failed = archiveKinds.filter(kind => inventory[kind] === null)
  const restoring = restoreResult?.state === "unverified"
  const showRestoreLink = !pending && restoreResult?.state === "active" && restoreResult.version === refreshVersion
  return <WorkspaceCard title="Archived projects">
    {(rows.length > 0 || search) && <Input type="search" aria-label="Find archived project"
      placeholder="Search by project name or type" value={search} disabled={busy}
      onChange={event => setSearch(event.currentTarget.value)} />}
    <RefreshStatus pending={pending} pageRead>
      {pending ? "Reading archived projects…" :
        terms.length ? visibleRows.length ? visibleRows.length + " of " + rows.length + " archived projects" :
          failed.length ? "No matches in the archives that could be loaded" : "No archived projects match your search" :
        rows.length ? rows.length + " archived projects" : failed.length ? "Archive inventory incomplete" : "No archived projects"}
    </RefreshStatus>
    {restoring && <p role="alert" className="text-sm text-destructive">
      {pending || restoreResult.version !== refreshVersion ? "Checking where the project is…" :
        "Restore could not be confirmed. Refresh to check the project; the restore will not be sent again."}
    </p>}
    {!pending && restoreResult?.state === "archived" && restoreResult.version === refreshVersion &&
      <p role="status" className="text-sm">The project is still in Archives.</p>}
    {showRestoreLink && <p className="text-sm">
      Project found in Hosting.{" "}
      <a href={restoredHref} className={buttonVariants({ variant: "link" })}>Open project</a>
    </p>}
    {!pending && !showRestoreLink && !restoring && linkedKind && inventory[linkedKind] != null && !linked &&
      <p className="text-sm text-muted-foreground">The linked project is not in Archives.</p>}
    {visibleRows.length > 0 && <div className="overflow-auto rounded-md border">
      <table className="w-full text-sm" aria-label="Archived projects">
        <thead className={inventoryTableHeadClass}><tr>
          <th scope="col" className={inventoryTableCellClass}>Project</th>
          <th scope="col" className={inventoryTableCellClass}>Type</th>
          <th scope="col" className={inventoryTableCellClass}>Status</th>
          <th scope="col" className={inventoryTableCellClass}><span className="sr-only">Actions</span></th>
        </tr></thead>
        <tbody>{visibleRows.map(row => <tr key={row.id} className="border-b last:border-b-0">
          <td className="px-3 py-2 break-all">{row.name ?? row.id}
            {row === linked && <p className="text-xs text-muted-foreground">Linked project</p>}
          </td>
          <td className="px-3 py-2">{labels[row.kind]}</td>
          <td className="px-3 py-2">{row.state === "retained" ? "Archived" : "Needs review"}</td>
          <td className="px-2 py-1 text-right">
            {row.state === "retained" && <DropdownMenu>
              <DropdownMenuTrigger type="button" disabled={!ready || busy || restoring}
                aria-label={"Actions for " + (row.name ?? row.id)}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50">
                <MoreHorizontalIcon className="size-4" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => void run(row, "restore")}>Restore</DropdownMenuItem>
                <DropdownMenuItem onClick={() => void run(row, "backup")}>Create backup</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => void run(row, "delete")}>Delete permanently</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>}
          </td>
        </tr>)}</tbody>
      </table>
    </div>}
    {!pending && failed.length > 0 && <p role="alert" className="text-sm text-destructive">{failed.map(kind => labels[kind]).join(", ")} archive inventory unavailable.</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {confirm.dialog}
  </WorkspaceCard>
}
