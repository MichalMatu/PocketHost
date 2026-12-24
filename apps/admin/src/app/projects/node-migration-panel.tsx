import * as React from "react"
import { WorkspaceCard } from "@/components/project-workspace"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useActionConfirmation } from "@/components/action-confirmation"
import type { Candidate } from "./node-project-client"

const api = "/api/v1/node-projects/backup"
const archiveName = /^node-migration-[a-f0-9-]{36}-[a-f0-9]{64}\.tar$/
const sha = /^[a-f0-9]{64}$/
const projectIdPattern = /^node-[a-f0-9]{32}$/
const releasePattern = /^r-[a-f0-9]{32}$/
const snapshotPattern = /^snapshot-[a-f0-9]{32}$/
type Common = {
  ownerAuthorized: boolean
  busy: boolean
  getJson: (url: string, method?: "POST", body?: unknown) => Promise<Record<string, unknown>>
  action: (fn: () => Promise<void>) => void
  onMessage?: (message: string) => void
}
type DataSnapshot = { snapshot: string; createdAt: string; schema: 1 | 2 }
type Archive = { name: string; bytes: number }

function validBytes(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 128 * 1024 * 1024
}
function readArchives(value: Record<string, unknown>): { archives: Archive[]; enabled: boolean } {
  if (typeof value.enabled !== "boolean" || !Array.isArray(value.archives) || value.archives.length > 64)
    throw new Error("Invalid migration archive inventory")
  const names = new Set<string>()
  const archives = value.archives.map((item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("Invalid migration archive")
    const row = item as Record<string, unknown>
    if (typeof row.name !== "string" || !archiveName.test(row.name) ||
        names.has(row.name) || !validBytes(row.bytes)) throw new Error("Invalid migration archive")
    names.add(row.name)
    return { name: row.name, bytes: row.bytes }
  })
  return { archives, enabled: value.enabled }
}

function useLiveSession() {
  const live = React.useRef(false)
  React.useLayoutEffect(() => {
    live.current = true
    return () => { live.current = false }
  }, [])
  return live
}

/** Explicit selection of one verified source release and one detached v2 snapshot. */
export function NodeMigrationExport({ projectId, releases, snapshots, enabled, ownerAuthorized,
  busy, getJson, action, onMessage, standalone = false }: Common & {
    projectId: string; releases: Candidate[]; snapshots: DataSnapshot[]; enabled: boolean; standalone?: boolean
  }) {
  const [release, setRelease] = React.useState<string | null>(null)
  const [snapshot, setSnapshot] = React.useState<string | null>(null)
  const [uncertain, setUncertain] = React.useState(false)
  const live = useLiveSession()
  const availableReleases = releases.filter(item => item.sourceIntegrity === "verified" && releasePattern.test(item.id))
  const availableSnapshots = snapshots.filter(item => item.schema === 2 && snapshotPattern.test(item.snapshot))
  const ready = enabled && ownerAuthorized && !busy && !uncertain &&
    projectIdPattern.test(projectId) && availableReleases.some(item => item.id === release) &&
    availableSnapshots.some(item => item.snapshot === snapshot)
  const confirmation = useActionConfirmation(JSON.stringify([projectId, release, snapshot]), ready)
  const exportArchive = async () => {
    if (!ready || !release || !snapshot) return
    if (!await confirmation.confirm({
      title: "Export project migration archive",
      description: "Source release " + release + "\nData snapshot " + snapshot +
        "\nBoth are independently verified, not captured atomically. The separate Restic recovery key is required and is not included.",
      confirmLabel: "Export migration archive",
    }) || !live.current) return
    action(async () => {
      try {
        const receipt = await getJson(api + "/migration-export", "POST", { approved: true, projectId, release, snapshot })
        if (!live.current) return
        if (receipt.migrationExported !== true || receipt.projectId !== projectId ||
            typeof receipt.snapshot !== "string" || !sha.test(receipt.snapshot) ||
            typeof receipt.name !== "string" || !archiveName.test(receipt.name) ||
            typeof receipt.sha256 !== "string" || !sha.test(receipt.sha256) ||
            !receipt.name.endsWith("-" + receipt.sha256 + ".tar") || !validBytes(receipt.bytes))
          throw new Error("Invalid migration export receipt")
        onMessage?.("Verified encrypted migration archive saved in File Manager / Termux Home / PocketHost-Backups.")
      } catch {
        if (!live.current) return
        setUncertain(true)
        throw new Error("Migration export unconfirmed. Inspect archives in Backups before inspecting data again and retrying.")
      }
    })
  }
  const content = <>
    {!standalone && <h3 className="text-sm font-semibold">Project migration</h3>}
    <p className="text-xs text-muted-foreground">Export one source release and one detached data snapshot as an encrypted archive. Recovery requires the separate Restic key.</p>
    <div className="flex flex-wrap gap-2">
      <Select value={release} onValueChange={setRelease} disabled={!enabled || !ownerAuthorized || busy || uncertain}>
        <SelectTrigger aria-label="Migration source release"><SelectValue placeholder="Choose source release" /></SelectTrigger>
        <SelectContent>{availableReleases.map(item => <SelectItem key={item.id} value={item.id}>
          {item.id.slice(0, 14)} · {item.dependencyPlan.packageVersion}
        </SelectItem>)}</SelectContent>
      </Select>
      <Select value={snapshot} onValueChange={setSnapshot} disabled={!enabled || !ownerAuthorized || busy || uncertain}>
        <SelectTrigger aria-label="Migration data snapshot"><SelectValue placeholder="Choose data snapshot" /></SelectTrigger>
        <SelectContent>{availableSnapshots.map(item => <SelectItem key={item.snapshot} value={item.snapshot}>
          {item.snapshot.slice(0, 20)} · {new Date(item.createdAt).toLocaleDateString()}
        </SelectItem>)}</SelectContent>
      </Select>
      <Button variant="outline" disabled={!ready} onClick={() => void exportArchive()}>Export migration archive</Button>
    </div>
    {!availableReleases.length && <p className="text-xs text-muted-foreground">Refresh verified source releases before exporting.</p>}
    {!availableSnapshots.length && <p className="text-xs text-muted-foreground">A schema-v2 detached data snapshot is required.</p>}
    {confirmation.dialog}
  </>
  if (standalone) return <WorkspaceCard title="Project migration">{content}</WorkspaceCard>
  return <section aria-label="Project migration export" className="space-y-2 rounded-md border p-3">{content}</section>
}

/** Archive inventory is independent of the source Restic repository. */
export function NodeMigrationRecovery({ ownerAuthorized, busy, getJson, action, onMessage, keyReady }: Common & { keyReady: boolean }) {
  const [inventory, setInventory] = React.useState<{ archives: Archive[]; enabled: boolean } | null>(null)
  const [selected, setSelected] = React.useState<string | null>(null)
  const [uncertain, setUncertain] = React.useState(false)
  const live = useLiveSession()
  const version = React.useRef(0)
  const ready = ownerAuthorized && !busy && keyReady && !uncertain && inventory?.enabled === true &&
    inventory.archives.some(item => item.name === selected)
  const confirmation = useActionConfirmation(JSON.stringify([selected, inventory]), ready)
  const inspect = async () => {
    const current = ++version.current
    setInventory(null); setSelected(null)
    const result = readArchives(await getJson(api + "/migration"))
    if (!live.current || version.current !== current) return
    setInventory(result)
    setUncertain(false)
  }
  const restore = async () => {
    if (!ready || !selected) return
    const name = selected
    if (!await confirmation.confirm({
      title: "Recover project to private staging",
      description: name + "\nVerify and recover source and data under a new project ID. No live files are replaced, no application is started.",
      confirmLabel: "Recover to staging",
    }) || !live.current) return
    action(async () => {
      try {
        const result = await getJson(api + "/migration-restore", "POST", { approved: true, name })
        if (!live.current) return
        if (result.status !== "staged-not-active" || result.runtime !== "not-provisioned" ||
            result.consistency !== "independently-verified" ||
            typeof result.projectId !== "string" || !projectIdPattern.test(result.projectId) ||
            typeof result.originalProjectId !== "string" || !projectIdPattern.test(result.originalProjectId) ||
            result.projectId === result.originalProjectId ||
            typeof result.release !== "string" || !releasePattern.test(result.release) ||
            typeof result.stagingId !== "string" || !/^recovered-[A-Za-z0-9]{6}$/.test(result.stagingId))
          throw new Error("Invalid recovery receipt")
        setSelected(null)
        onMessage?.("Recovered new project " + result.projectId + " to private staging (" + result.stagingId + "). No live files replaced; not started.")
      } catch {
        if (!live.current) return
        setUncertain(true)
        throw new Error("Migration recovery unconfirmed. Check private staging before retrying; no automatic retry.")
      }
    })
  }
  return <section aria-label="Project migration recovery" className="space-y-2 rounded-md border p-3">
    <h3 className="text-sm font-semibold">Project migration archives</h3>
    <p className="text-xs text-muted-foreground">Export from Projects / Application data. Archives are in File Manager / Termux Home / PocketHost-Backups. The recovery key is separate.</p>
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" disabled={!ownerAuthorized || busy} onClick={() => action(inspect)}>Inspect migration archives</Button>
      <Select value={selected} onValueChange={setSelected} disabled={!ownerAuthorized || busy || !inventory?.enabled || uncertain}>
        <SelectTrigger aria-label="Migration archive"><SelectValue placeholder="Choose archive" /></SelectTrigger>
        <SelectContent>{inventory?.archives.map(item => <SelectItem key={item.name} value={item.name}>
          {item.name.slice(15, 23)} · {item.name.slice(-16, -4)} · {(item.bytes / 1024 ** 2).toFixed(1)} MiB
        </SelectItem>)}</SelectContent>
      </Select>
      <Button variant="outline" disabled={!ready} onClick={() => void restore()}>Recover to staging</Button>
    </div>
    {inventory && !inventory.archives.length && <p className="text-xs text-muted-foreground">No migration archives listed.</p>}
    {inventory && !keyReady && <p className="text-xs text-muted-foreground">The existing private recovery key is required.</p>}
    {confirmation.dialog}
  </section>
}
