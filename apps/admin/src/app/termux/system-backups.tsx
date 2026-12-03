import { usePageReadRegistration } from "@/contexts/page-read-context"
import * as React from "react"
import { ContentLoading } from "@/components/content-loading"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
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
export function FullTermuxBackups({ detected, detectionPending = false, detectionError = false, refreshToken = 0 }: { detected: boolean; detectionPending?: boolean; detectionError?: boolean; refreshToken?: number }) {
  const [scope, setScope] = React.useState<Scope>("home")
  const [status, setStatus] = React.useState<ResticState | null>(null)
  const [records, setRecords] = React.useState<Snapshot[] | null>(null)
  const [busy, setBusy] = React.useState(false)
  const registerRead = usePageReadRegistration()
  const [message, setMessage] = React.useState("")
  const [error, setError] = React.useState("")
  const run = async (name: "backup" | "check" | "restore" | "forget", id?: string) => {
    if (busy || !detected || !status || !!error) return
    const prompt = name === "backup" ? "Create a local encrypted Restic backup of Termux " + scope + "?" :
      name === "restore" ? "Restore the selected snapshot into an isolated directory, without replacing running files?" :
      name === "forget" ? "Permanently forget and prune this selected backup?" :
      "Run the full Restic integrity check?"
    if (!window.confirm(prompt)) return
    setBusy(true); setMessage(""); setError("")
    try {
      const listing = async () => {
        const response = await get<{ snapshots: Snapshot[] }>("?mode=system-snapshots&scope=" + scope)
        if (!Array.isArray(response.snapshots) || response.snapshots.length > 40 ||
            !response.snapshots.every(item =>
              /^[a-f0-9]{64}$/.test(item.id) &&
              typeof item.time === "string" && item.time.length <= 60))
          throw new Error("Untrusted Restic snapshot inventory")
        return response.snapshots
      }
      // Check the selected scope directly rather than trusting potentially
      // stale React state. A newly initialized repository starts empty.
      const currentStatus = name === "backup" || name === "forget"
        ? await get<{ restic: ResticState }>("?mode=restic-status")
        : null
      const before = name === "backup" || name === "forget"
        ? currentStatus?.restic.initialized ? await listing() : []
        : null
      if (name === "forget" && (!id || !before?.some(item => item.id === id)))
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
      const restic = await get<{ restic: ResticState }>("?mode=restic-status")
      if (!restic.restic?.initialized || !restic.restic.repositoryPresent ||
          !restic.restic.keyPresent)
        throw new Error("Restic repository status unverified")
      const after = await listing()
      if (name === "backup" &&
          !after.some(item => !before?.some(previous => previous.id === item.id)))
        throw new Error("New snapshot was not observed")
      if (name === "forget" && (!id || after.some(item => item.id === id)))
        throw new Error("Forgotten snapshot still present")
      if (name === "restore" && (!id || !after.some(item => item.id === id)))
        throw new Error("Restored snapshot is no longer in selected scope")
      setStatus(restic.restic)
      setRecords(after)
      setMessage(name === "restore"
        ? "Restic restored to isolated staging (host verified). Running files were not replaced."
        : name === "backup" ? "New encrypted backup confirmed in snapshot inventory."
        : name === "forget" ? "Snapshot removal confirmed in inventory."
        : "Restic repository integrity check completed successfully.")
    } catch {
      setStatus(null); setRecords(null)
      setError("Backup operation result unconfirmed. Refresh and inspect snapshots before retrying; no automatic retry.")
    } finally { setBusy(false) }
  }
  React.useEffect(() => {
    if (!detected) return
    let active = true
    const finish = registerRead?.()
    void get<{ restic: ResticState }>("?mode=restic-status").then(async result => {
      if (!active) return
      setStatus(result.restic)
      if (!result.restic.initialized) { setRecords([]); setError(""); return }
      const listing = await get<{ snapshots: Snapshot[] }>("?mode=system-snapshots&scope=" + scope)
      if (!Array.isArray(listing.snapshots) || listing.snapshots.length > 40 ||
        !listing.snapshots.every(item => /^[a-f0-9]{64}$/.test(item.id))) throw new Error("Invalid backup records")
      if (active) { setRecords(listing.snapshots); setError("") }
    }).catch(() => { if (active) { setStatus(null); setRecords(null); setError("Restic inventory unavailable. Refresh before using backup controls.") } })
      .finally(() => finish?.())
    return () => { active = false; finish?.() }
  }, [detected, refreshToken, scope, registerRead])
  return <Card>
    <CardHeader>
      <CardTitle><h2>Full Termux backups with Restic</h2></CardTitle>
      <CardDescription>Local encrypted backups · key excluded · restores go to staging. Keep a separate copy and recovery key outside this phone.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-3">
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor="h34-restic-scope" className="text-sm">Backup scope</label>
      <select id="h34-restic-scope" aria-label="Termux backup scope" value={scope}
        className="rounded-md border bg-background p-2" disabled={busy}
        onChange={event => { setScope(event.target.value as Scope); setRecords(null) }}>
        <option value="home">HOME · projects and settings</option>
        <option value="prefix">PREFIX · installed Termux programs</option>
        <option value="all">HOME + PREFIX · full Termux</option>
      </select>
      <Badge variant="outline">{!status ? "Repository unverified" : status.initialized ? "Encrypted repository ready" : "Not initialized"}</Badge>
    </div>
    <div className="flex flex-wrap gap-2">
      <Button disabled={busy || !detected || !status || !!error} onClick={() => void run("backup")}>Create full backup</Button>
      <Button variant="outline" disabled={busy || !detected || !status?.initialized || !!error}
        onClick={() => void run("check")}>Verify repository</Button>

    </div>
    {!detected && (detectionPending ? <ContentLoading label="Checking Restic…" /> : <p role="status" className="text-sm">{detectionError ? "Restic detection unavailable. Retry Refresh." : "Restic not detected. Install it using Packages."}</p>)}
    <div className="max-h-64 space-y-2 overflow-auto">
      {detected && records === null && !error && <ContentLoading label="Reading backup snapshots" rows={2} />}
      {records?.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-b p-2">
        <div className="text-xs">
          <p>{item.time.slice(0, 19).replace("T", " ")}</p>
          <p className="font-mono text-muted-foreground">{item.id.slice(0, 18)}…</p>
        </div>
        <div className="flex flex-wrap gap-1">
          <Button variant="outline" disabled={busy} onClick={() => void run("restore", item.id)}>Restore to staging</Button>
          <Button variant="outline" disabled={busy} onClick={() => void run("forget", item.id)}>Forget</Button>
        </div>
      </div>)}
      {records?.length === 0 && <p className="text-sm text-muted-foreground">No snapshots for this scope.</p>}
    </div>
    {busy && <p role="status">Restic command running…</p>}
    {message && <p role="status" className="text-sm">{message}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </CardContent>
  </Card>
}
