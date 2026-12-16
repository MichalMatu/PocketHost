import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { MoreHorizontalIcon } from "lucide-react"
import { WorkspaceCard } from "@/components/project-workspace"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { inventoryTableHeadClass, inventoryTableCellClass } from "@/components/inventory-table"
import { RefreshStatus } from "@/components/refresh-status"
import { useActionConfirmation } from "@/components/action-confirmation"
import { formatBytes } from "@/lib/format-memory"
import { useHostingOwnerToken } from "../security/hosting-session"
import { useHostingToast } from "../use-hosting-toast"
import { captureProjectBackup } from "./project-backup-client"
import { deleteHostingProject, reviewProjectDeletion, type LifecycleKind } from "./hosting-lifecycle-client"
import { archiveKinds, readArchivedProjects, reviewArchiveRestore, restoreArchivedProject, verifyArchivedOutcome, type ArchivedProject } from "./hosting-archive-client"

type Inventory = Partial<Record<LifecycleKind, ArchivedProject[] | null>>
type Sample = { token: string; refreshVersion: number; inventory: Inventory }
const labels = { static: "Static", node: "Node", python: "Python" }

export function ArchivedProjects({ refreshVersion, disabled = false, onBusy }: {
  refreshVersion: number; disabled?: boolean; onBusy?: (busy: boolean) => void
}) {
  const token = useHostingOwnerToken()
  const [sample, setSample] = useState<Sample | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const flight = useRef(false)
  const current = useRef<AbortController | null>(null)
  const notify = useHostingToast("success")
  const sameOwner = sample?.token === token
  const inventory = sameOwner ? sample.inventory : {}
  const pending = !sameOwner || sample.refreshVersion !== refreshVersion
  const rows = archiveKinds.flatMap(kind => inventory[kind] ?? [])
  const ready = !pending && !disabled && !error
  const scope = JSON.stringify([token, refreshVersion, inventory])
  const confirm = useActionConfirmation(scope, ready)
  useLayoutEffect(() => {
    const controller = new AbortController()
    current.current = controller
    return () => { controller.abort(); current.current = null }
  }, [scope, ready])

  useEffect(() => {
    const controller = new AbortController()
    void Promise.allSettled(archiveKinds.map(kind => readArchivedProjects(kind, token, controller.signal))).then(results => {
      if (controller.signal.aborted) return
      const next: Inventory = {}
      results.forEach((result, index) => {
        next[archiveKinds[index]!] = result.status === "fulfilled" ? result.value : null
      })
      setSample({ token, refreshVersion, inventory: next })
      setError("")
    })
    return () => controller.abort()
  }, [token, refreshVersion])

  const run = async (row: ArchivedProject, operation: "restore" | "delete" | "backup") => {
    const admission = current.current
    if (!ready || !admission || flight.current || !row.name || row.state !== "retained") return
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
        notify(operation === "restore" ? "Project restored without starting." : "Archived project permanently deleted.")
      }
    } catch (cause) {
      if (!admission.signal.aborted) {
        if (submitted) setError(cause instanceof Error ? cause.message : "Archive operation unconfirmed. Refresh before continuing.")
        else notify(cause instanceof Error ? cause.message : "Archive review unavailable.", "warning")
      }
    } finally { flight.current = false; setBusy(false); onBusy?.(false) }
  }
  const failed = archiveKinds.filter(kind => inventory[kind] === null)
  return <WorkspaceCard title="Archived projects">
    <RefreshStatus pending={pending} pageRead>
      {pending ? "Reading archived projects…" : rows.length ? rows.length + " archived projects" : failed.length ? "Archive inventory incomplete" : "No archived projects"}
    </RefreshStatus>
    {rows.length > 0 && <div className="overflow-auto rounded-md border">
      <table className="w-full text-sm" aria-label="Archived projects">
        <thead className={inventoryTableHeadClass}><tr>
          <th scope="col" className={inventoryTableCellClass}>Project</th>
          <th scope="col" className={inventoryTableCellClass}>Type</th>
          <th scope="col" className={inventoryTableCellClass}>Status</th>
          <th scope="col" className={inventoryTableCellClass}><span className="sr-only">Actions</span></th>
        </tr></thead>
        <tbody>{rows.map(row => <tr key={row.id} className="border-b last:border-b-0">
          <td className="px-3 py-2 break-all">{row.name ?? row.id}</td>
          <td className="px-3 py-2">{labels[row.kind]}</td>
          <td className="px-3 py-2">{row.state === "retained" ? "Archived" : "Needs review"}</td>
          <td className="px-2 py-1 text-right">
            {row.state === "retained" && <DropdownMenu>
              <DropdownMenuTrigger type="button" disabled={!ready || busy}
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
