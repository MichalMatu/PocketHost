import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { WorkspaceCard } from "@/components/project-workspace"
import { RefreshStatus } from "@/components/refresh-status"
import { inventoryTableHeadClass, inventoryTableCellClass } from "@/components/inventory-table"
import { formatBytes } from "@/lib/format-memory"
import { useHostingOwnerToken } from "../security/hosting-session"
import { useHostingToast } from "../use-hosting-toast"
import { captureProjectBackup, readProjectBackups, stageProjectBackup,
  type ProjectBackup, type ProjectBackupInventory, type ProjectBackupTarget } from "./project-backup-client"
import type { LifecycleKind } from "./hosting-lifecycle-client"

const kinds = ["static", "node", "python"] as const
const labels = { static: "Static", node: "Node", python: "Python" }
type Target = ProjectBackupTarget & { archived?: boolean; captureAllowed: boolean }
type Props = { target?: Target; refreshVersion: number; disabled?: boolean; onBusy?: (busy: boolean) => void; runWrite?: (job: () => Promise<void>) => void }
type Inventory = Partial<Record<LifecycleKind, ProjectBackupInventory | null>>

export function ProjectBackupsPanel(props: Props) {
  const token = useHostingOwnerToken()
  const key = JSON.stringify([token, props.target?.kind, props.target?.id, props.target?.archived, props.refreshVersion])
  return <BackupSession key={key} {...props} token={token} />
}

function BackupSession({ target, refreshVersion, disabled, onBusy, runWrite, token }: Props & { token: string }) {
  const [inventory, setInventory] = useState<Inventory | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const flight = useRef(false)
  const active = useRef(false)
  const notify = useHostingToast("success")
  const kind = target?.kind
  const id = target?.id
  useEffect(() => {
    active.current = true
    const controller = new AbortController()
    const requested = kind ? [kind] : kinds
    void Promise.allSettled(requested.map(item => readProjectBackups(item, token, id, controller.signal))).then(results => {
      if (controller.signal.aborted) return
      const next: Inventory = {}
      results.forEach((result, index) => {
        next[requested[index]!] = result.status === "fulfilled" ? result.value : null
      })
      setInventory(next)
    })
    return () => { active.current = false; controller.abort() }
  }, [kind, id, token, refreshVersion])

  const rows = kinds.flatMap(item => (inventory?.[item]?.snapshots ?? []).map(row => ({ kind: item, row })))
  rows.sort((a, b) => b.row.time.localeCompare(a.row.time))
  const failed = kinds.filter(item => inventory?.[item] === null)
  const blocked = disabled || busy || inventory === null || !!error

  const run = (item: LifecycleKind, selected?: ProjectBackup) => {
    if (blocked || flight.current || !inventory?.[item]?.enabled) return
    const current = selected ? { kind: item, id: selected.projectId } : target
    if (!current || (!selected && !target?.captureAllowed) ||
        (selected && !inventory[item]?.snapshots.some(row => row.snapshot === selected.snapshot && row.projectId === selected.projectId))) return
    const job = async () => {
      flight.current = true
      setBusy(true)
      onBusy?.(true)
      try {
        if (selected) {
          const receipt = await stageProjectBackup(current, selected, token)
          if (active.current) notify("Verified restore copy: " + receipt.stagingId + ". Live data unchanged.")
        } else {
          const next = await captureProjectBackup(current, target?.archived === true, token)
          if (active.current) {
            setInventory(previous => ({ ...previous, [item]: next }))
            notify("Project backup created.")
          }
        }
      } catch {
        if (active.current) setError("Backup operation unconfirmed. Inspect storage and refresh before retrying.")
      } finally {
        flight.current = false
        if (active.current) setBusy(false)
        onBusy?.(false)
      }
    }
    if (runWrite) runWrite(job)
    else void job()
  }

  return <WorkspaceCard title={target ? "Project backups" : "Full project backups"}
    description="Local Restic backups. Restore to staging only; live data is unchanged. Logical size is not disk usage."
    action={target && <Button disabled={blocked || !target.captureAllowed || !inventory?.[target.kind]?.enabled}
      onClick={() => void run(target.kind)}>Create backup</Button>}>
    <RefreshStatus pending={inventory === null} pageRead>
      {inventory === null ? "Reading project backups…" : busy ? "Backup operation in progress…" :
        rows.length ? rows.length + " snapshots" : failed.length ? "Backup inventory incomplete" : "No project backups"}
    </RefreshStatus>
    {rows.length > 0 && <div className="overflow-auto rounded-md border">
      <table aria-label="Project backups" className="w-full text-sm">
        <thead className={inventoryTableHeadClass}><tr>
          {!target && <><th scope="col" className={inventoryTableCellClass}>Project ID</th><th scope="col" className={inventoryTableCellClass}>Type</th></>}
          <th scope="col" className={inventoryTableCellClass}>Snapshot</th>
          <th scope="col" className={inventoryTableCellClass}>Logical size</th>
          <th scope="col" className={inventoryTableCellClass}><span className="sr-only">Actions</span></th>
        </tr></thead>
        <tbody>{rows.map(({ kind: item, row }) => <tr key={item + ":" + row.snapshot} className="border-b last:border-b-0">
          {!target && <><td className="px-3 py-2 break-all">{row.projectId}</td><td className="px-3 py-2">{labels[item]}</td></>}
          <td className="px-3 py-2"><div>{new Date(row.time).toLocaleString()}</div>
            <div className="text-xs text-muted-foreground" title={row.snapshot}>{row.snapshot.slice(0, 12)}</div></td>
          <td className="px-3 py-2">{row.logicalBytes === undefined ? "—" : formatBytes(row.logicalBytes)}</td>
          <td className="px-2 py-1 text-right"><Button variant="outline" disabled={blocked || !inventory?.[item]?.enabled}
            aria-label={"Restore snapshot " + row.snapshot.slice(0, 12) + " to staging"}
            onClick={() => void run(item, row)}>Restore to staging</Button></td>
        </tr>)}</tbody>
      </table>
    </div>}
    {failed.length > 0 && <p role="alert" className="text-sm text-destructive">{failed.map(item => labels[item]).join(", ")} backup inventory unavailable.</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </WorkspaceCard>
}
