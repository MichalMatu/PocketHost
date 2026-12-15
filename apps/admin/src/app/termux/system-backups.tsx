import * as React from "react"
import { RefreshStatus } from "@/components/refresh-status"
import { inventoryTableHeadClass, inventoryTableCellClass } from "@/components/inventory-table"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { MoreHorizontalIcon } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { useActionConfirmation } from "@/components/action-confirmation"
const API = "/api/v1/termux-admin"
type Scope = "home" | "prefix" | "all"
type Snapshot = { id: string; time: string; paths: string[] }
type ResticState = { initialized: boolean; repositoryPresent: boolean; keyPresent: boolean }
const headers = { "Content-Type": "application/json", "X-PocketHost-Intent": "termux-admin" }
async function get<T>(query: string): Promise<T> {
  const response = await fetch(API + query, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error("Restic inventory unavailable")
  return response.json() as Promise<T>
}
async function post<T>(input: object): Promise<T> {
  const response = await fetch(API, { method: "POST", credentials: "same-origin", headers,
    body: JSON.stringify(input) })
  if (!response.ok) throw new Error("Restic command failed or was refused")
  return response.json() as Promise<T>
}
async function readStatus(): Promise<ResticState> {
  const { restic } = await get<{ restic: ResticState }>("?mode=restic-status")
  if (!restic || typeof restic.initialized !== "boolean" ||
      typeof restic.repositoryPresent !== "boolean" || typeof restic.keyPresent !== "boolean" ||
      (restic.initialized && (!restic.repositoryPresent || !restic.keyPresent)))
    throw new Error("Unverified Restic state")
  return restic
}
async function readSnapshots(scope: Scope): Promise<Snapshot[]> {
  const response = await get<{ snapshots: Snapshot[] }>("?mode=system-snapshots&scope=" + scope)
  if (!Array.isArray(response.snapshots) || response.snapshots.length > 40 ||
      !response.snapshots.every(item => item && /^[a-f0-9]{64}$/.test(item.id) &&
        typeof item.time === "string" && item.time.length <= 60))
    throw new Error("Untrusted Restic snapshot inventory")
  return response.snapshots
}
function snapshotDate(time: string): string {
  const date = new Date(time)
  return Number.isNaN(date.getTime()) ? time : date.toLocaleString(undefined, {
    dateStyle: "short", timeStyle: "short",
  })
}
export function FullTermuxBackups({ detected, detectionPending = false, detectionError = false, refreshToken = 0 }: { detected: boolean; detectionPending?: boolean; detectionError?: boolean; refreshToken?: number }) {
  const [{ scope, revision }, setSelection] = React.useState<{ scope: Scope; revision: number }>({ scope: "home", revision: 0 })
  const readKey = scope + ":" + revision + ":" + refreshToken
  const [completedKey, setCompletedKey] = React.useState<string | null>(null)
  const pending = detected && completedKey !== readKey
  const [status, setStatus] = React.useState<ResticState | null>(null)
  const [inventory, setInventory] = React.useState<{ scope: Scope; records: Snapshot[] } | null>(null)
  const records = detected && inventory?.scope === scope ? inventory.records : null
  const [busy, setBusy] = React.useState(false)
  const inFlight = React.useRef(false)
  const [message, setMessage] = React.useState("")
  const [error, setError] = React.useState("")
  const canMutate = detected && !pending && !busy && status !== null && records !== null && !error
  const repositoryReady = status?.initialized === true && status.repositoryPresent && status.keyPresent
  const confirmation = useActionConfirmation(JSON.stringify([readKey, status, records]), canMutate)
  const run = async (name: "backup" | "check" | "restore" | "forget", id?: string) => {
    if (inFlight.current || !canMutate || (name !== "backup" && !repositoryReady)) return
    if ((name === "restore" || name === "forget") && !records?.some(item => item.id === id)) return
    const prompt = name === "backup" ? "Create a local encrypted Restic backup of Termux " + scope + "?" :
      name === "restore" ? "Restore the selected snapshot into an isolated directory, without replacing running files?" :
      name === "forget" ? "Permanently delete snapshot " + id?.slice(0, 12) + " (" + scope + ")? Unused repository data will be pruned." +
        (records?.length === 1 ? " This is the last listed snapshot for this scope." : "") :
      "Run the full Restic integrity check?"
    const label = name === "backup" ? "Create full backup" : name === "restore" ? "Restore to staging" :
      name === "forget" ? "Delete snapshot" : "Check repository"
    if (!await confirmation.confirm({
      title: label,
      description: prompt + (name === "restore" ? " Snapshot: " + id + " (" + scope + ")." : ""),
      confirmLabel: label,
      destructive: name === "forget",
    }) || inFlight.current) return
    inFlight.current = true
    setBusy(true); setMessage(""); setError("")
    try {
      // Re-read exact scope for destructive and restore operations, not a stale UI row.
      const currentStatus = name !== "check" ? await readStatus() : null
      const before = currentStatus ? currentStatus.initialized ? await readSnapshots(scope) : [] : null
      if ((name === "forget" || name === "restore") && (!id || !before?.some(item => item.id === id)))
        throw new Error("Selected backup no longer exists")
      const receipt = await post<{ result?: { exit?: number; restoredTo?: string } }>({
        action: "restic-system", name, root: scope, path: id,
      })
      if (name === "restore") {
        const destination = receipt.result?.restoredTo
        if (typeof destination !== "string" ||
            !/\/h3-restic\/restores\/system-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(destination))
          throw new Error("Restic staging receipt unverified")
      } else if (receipt.result?.exit !== 0) {
        throw new Error("Restic completion receipt unverified")
      }
      const restic = await readStatus()
      if (!restic.initialized) throw new Error("Restic repository status unverified")
      const after = await readSnapshots(scope)
      if (name === "backup" &&
          !after.some(item => !before?.some(previous => previous.id === item.id)))
        throw new Error("New snapshot was not observed")
      if (name === "forget" && (!id || after.some(item => item.id === id)))
        throw new Error("Forgotten snapshot still present")
      if (name === "restore" && (!id || !after.some(item => item.id === id)))
        throw new Error("Restored snapshot is no longer in selected scope")
      setStatus(restic)
      setInventory({ scope, records: after })
      setMessage(name === "restore"
        ? "Restic restored to isolated staging (host verified). Running files were not replaced."
        : name === "backup" ? "New encrypted backup confirmed in snapshot inventory."
        : name === "forget" ? "Snapshot removal confirmed in inventory."
        : "Restic repository integrity check completed successfully.")
    } catch {
      setStatus(null); setInventory(null)
      setError("Backup operation result unconfirmed. Refresh and inspect snapshots before retrying; no automatic retry.")
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }
  React.useEffect(() => {
    let active = true
    if (!detected) {
      // Detection loss invalidates prior verification even if the scope has not changed.
      void Promise.resolve().then(() => { if (active) setCompletedKey(null) })
      return () => { active = false }
    }
    if (busy || !pending) return
    void readStatus().then(async current => {
      if (!active) return
      const snapshots = current.initialized ? await readSnapshots(scope) : []
      if (!active) return
      setStatus(current)
      setInventory({ scope, records: snapshots })
      setError("")
    }).catch(() => {
      if (!active) return
      setStatus(null); setInventory(null)
      setError("Restic inventory unavailable. Refresh before using backup controls.")
    }).finally(() => { if (active) setCompletedKey(readKey) })
    return () => { active = false }
  }, [detected, busy, pending, readKey, scope])
  return <Card>
    <CardHeader>
      <CardTitle><h2>Full Termux backups with Restic</h2></CardTitle>
      <CardDescription>Local encrypted backup; restore to staging. Keep an off-device copy and key.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-3">
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor="h34-restic-scope" className="text-sm">Backup scope</label>
      <select id="h34-restic-scope" aria-label="Termux backup scope" value={scope}
        className="w-full max-w-full rounded-md border bg-background p-2 sm:w-80" disabled={busy}
        onChange={event => {
          if (inFlight.current) return
          const next = event.target.value as Scope
          setSelection(current => ({ scope: next, revision: current.revision + 1 }))
          setMessage(""); setError("")
        }}>
        <option value="home">HOME · projects and settings</option>
        <option value="prefix">PREFIX · installed Termux programs</option>
        <option value="all">HOME + PREFIX · full Termux</option>
      </select>
    </div>
    <RefreshStatus pending={pending || detectionPending} pageRead>
      {!detected ? detectionPending ? "Checking Restic…" : detectionError ? "Restic detection unavailable." : "Restic not detected." :
        !status ? pending ? "Checking repository…" : "Repository unverified" :
        repositoryReady ? "Encrypted repository ready" : "Not initialized"}
    </RefreshStatus>
    <div className="flex flex-wrap gap-2">
      <Button disabled={!canMutate} onClick={() => void run("backup")}>Create full backup</Button>
      {repositoryReady && <Button variant="outline" disabled={!canMutate}
        onClick={() => void run("check")}>Verify repository</Button>}

    </div>
    <div role="region" aria-label="Termux snapshot inventory" aria-busy={pending}
      className={records?.length || (pending && inventory?.records.length) ? "h-36 overflow-auto rounded-md border" : undefined}>
      {!!records?.length && <table aria-label="Termux snapshots" className="w-full text-sm">
        <thead className={inventoryTableHeadClass}>
          <tr>
            <th scope="col" className={inventoryTableCellClass}>Snapshot</th>
            <th scope="col" className={inventoryTableCellClass}><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {records?.map(item => <tr key={item.id} className="border-b last:border-b-0">
            <td className="px-3 py-2">
              <div className="break-words" title={item.time}>{snapshotDate(item.time)}</div>
              <div className="text-xs text-muted-foreground">{item.id.slice(0, 12)}</div>
            </td>
            <td className="px-2 py-1 text-right">
              <DropdownMenu key={readKey}>
                <DropdownMenuTrigger type="button" disabled={!canMutate || !repositoryReady}
                  aria-label={"Actions for Termux snapshot " + item.id.slice(0, 12)}
                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50">
                  <MoreHorizontalIcon className="size-4" aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem disabled={!canMutate || !repositoryReady} onClick={() => void run("restore", item.id)}>Restore to staging</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" disabled={!canMutate || !repositoryReady} onClick={() => void run("forget", item.id)}>Delete snapshot</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </td>
          </tr>)}
        </tbody>
      </table>}
      {pending && !records?.length ? <p className="p-3 text-sm text-muted-foreground">Reading backup snapshots…</p> :
        error ? <p role="alert" className="p-3 text-sm text-destructive">{error}</p> :
        records?.length === 0 ? <p className="p-3 text-sm text-muted-foreground">No snapshots for this scope.</p> : null}
    </div>
    {busy && <p role="status">Restic command running…</p>}
    {message && <p role="status" className="text-sm">{message}</p>}
    {confirmation.dialog}
    </CardContent>
  </Card>
}
