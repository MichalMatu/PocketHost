import { usePageReadRegistration } from "@/contexts/page-read-context"
import * as React from "react"
import { encodeUpload, validateUploads, type UploadJob } from "./file-import"
import { ContentLoading } from "@/components/content-loading"
import { Button } from "@/components/ui/button"
import { useActionConfirmation } from "@/components/action-confirmation"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { ChevronDownIcon, FolderIcon } from "lucide-react"
import { FileListRows } from "./file-list"
import { buildCopyPlan, canSelectCopy, checkCopyListings, maxCopyCount, type FileEntry } from "./file-copy"

type Root = "home" | "prefix" | "shared"
type Listing = { path: string; entries: FileEntry[]; truncated: boolean }
type QuickLocation = { label: string; root: Root; path: string }
const locationLabels: Record<Root, string> = {
  home: "Termux Home",
  prefix: "Termux System",
  shared: "Phone Storage",
}
const quickLocationCandidates: QuickLocation[] = [
  { label: "Projects", root: "home", path: "Projects" },
  { label: "Downloads", root: "shared", path: "Download" },
  { label: "Documents", root: "shared", path: "Documents" },
]
const api = "/api/v1/termux-admin"
const headers = { "Content-Type": "application/json", "X-PocketHost-Intent": "termux-admin" }
async function browse(root: Root, folder: string): Promise<Listing> {
  const response = await fetch(api + "?mode=browse-root&root=" + root + "&path=" + encodeURIComponent(folder),
    { cache: "no-store", credentials: "same-origin", signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error("Directory cannot be inspected")
  const data = await response.json() as Listing
  if (!Array.isArray(data.entries) || data.entries.length > 300 ||
    !data.entries.every(item => typeof item.name === "string" && typeof item.bytes === "number" &&
      ["file", "directory", "link", "other"].includes(item.kind)))
    throw new Error("Invalid file listing")
  return data
}
async function operate<T>(payload: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const response = await fetch(api, {
    method: "POST", headers, credentials: "same-origin", body: JSON.stringify({ action: "full-file", ...payload }), signal,
  })
  if (!response.ok) throw new Error("Filesystem operation refused")
  return response.json() as Promise<T>
}
export function TermuxFileExplorer({ refreshToken = 0 }: { refreshToken?: number }) {
  const [root, setRoot] = React.useState<Root>("home")
  const [folder, setFolder] = React.useState("")
  const currentLocation = React.useRef<{ root: Root; folder: string }>({ root: "home", folder: "" })
  const [available, setAvailable] = React.useState<{ id: Root; available: boolean }[] | null>(null)
  const [quickLocations, setQuickLocations] = React.useState<QuickLocation[]>([])
  const [checkingLocations, setCheckingLocations] = React.useState(true)
  const registerRead = usePageReadRegistration()
  const [listing, setListing] = React.useState<Listing | null>(null)
  const [target, setTarget] = React.useState("")
  const [destination, setDestination] = React.useState("")
  const [content, setContent] = React.useState("")
  const [editing, setEditing] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const uploadJob = React.useRef<UploadJob | null>(null)
  const listingEpoch = React.useRef(0)
  const [batchActive, setBatchActive] = React.useState<"import" | "copy" | null>(null)
  const [batchStopping, setBatchStopping] = React.useState(false)
  React.useLayoutEffect(() => () => {
    if (uploadJob.current) {
      uploadJob.current.stopped = true
      uploadJob.current.detached = true
    }
  }, [])
  const [pendingTransfer, setPendingTransfer] = React.useState<"copy" | "copy-tree" | "move" | null>(null)
  const [activeMenu, setActiveMenu] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState("")
  const [error, setError] = React.useState("")
  const [selection, setSelection] = React.useState<{
    listing: Listing; refreshToken: number; names: string[]; destination: string
  } | null>(null)
  const currentSelection = selection?.listing === listing && selection.refreshToken === refreshToken ? selection : null
  const selectedNames = currentSelection?.names ?? []
  const copyDestination = currentSelection?.destination ?? ""
  const toggleCopy = (name: string) => {
    if (busy || !listing || !listing.entries.some(entry => entry.name === name && canSelectCopy(entry))) return
    const names = selectedNames.includes(name) ? selectedNames.filter(value => value !== name) :
      selectedNames.length < maxCopyCount ? [...selectedNames, name] : selectedNames
    setSelection(names.length ? { listing, refreshToken, names, destination: copyDestination } : null)
  }
  const combine = (name: string) => [folder, name].filter(Boolean).join("/")
  // Never carry the previous file's text into another path.
  const chooseTarget = (path: string) => {
    setTarget(path)
    setContent("")
    setEditing(false)
    setPendingTransfer(null)
  }
  const stageTransfer = (operation: "copy" | "copy-tree" | "move", path: string) => {
    chooseTarget(path)
    setPendingTransfer(operation)
    setNotice("")
  }
  const load = React.useCallback(async (selected: Root, relative: string) => {
    setBusy(true); setError(""); setSelection(null)
    try {
      const data = await browse(selected, relative)
      currentLocation.current = { root: selected, folder: relative }
      setRoot(selected); setFolder(relative); setListing(data)
      setEditing(false); setTarget(""); setContent(""); setDestination(""); setNotice("")
      setPendingTransfer(null); setActiveMenu(null)
    } catch (e) { setError(e instanceof Error ? e.message : "Browsing failed") }
    finally { setBusy(false) }
  }, [])
  React.useEffect(() => {
    let active = true
    const finish = registerRead?.()
    const location = currentLocation.current
    const epoch = listingEpoch.current
    void Promise.all([
      fetch(api + "?mode=file-roots", { credentials: "same-origin", signal: AbortSignal.timeout(10_000) }).then(res => {
        if (!res.ok) throw new Error("Filesystem roots unavailable")
        return res.json() as Promise<{ roots: { id: Root; available: boolean }[] }>
      }),
      browse(location.root, location.folder),
    ]).then(([roots, data]) => {
      if (!active || uploadJob.current || epoch !== listingEpoch.current || currentLocation.current.root !== location.root ||
        currentLocation.current.folder !== location.folder) return
      setAvailable(roots.roots); setListing(data); setError("")
    }).catch(() => { if (active && !uploadJob.current && epoch === listingEpoch.current) setError("File inventory unavailable. Last listing retained.") })
      .finally(() => finish?.())
    return () => { active = false; finish?.() }
  }, [refreshToken, registerRead])
  // Only expose shortcuts that exist and can actually be browsed. Never create directories here.
  React.useEffect(() => {
    let active = true
    const finish = registerRead?.()
    void Promise.resolve().then(() => { if (active) setCheckingLocations(true) })
    void Promise.allSettled([browse("home", ""), browse("shared", "")]).then(async results => {
      const candidates = quickLocationCandidates.filter(candidate => {
        const result = results[candidate.root === "home" ? 0 : 1]
        return result?.status === "fulfilled" &&
          result.value.entries.some(entry => entry.name === candidate.path && entry.kind === "directory")
      })
      const verified = await Promise.all(candidates.map(async candidate => {
        try {
          await browse(candidate.root, candidate.path)
          return candidate
        } catch {
          return null
        }
      }))
      if (active) {
        setQuickLocations(verified.filter((candidate): candidate is QuickLocation => candidate !== null))
        setCheckingLocations(false)
      }
    }).finally(() => finish?.())
    return () => { active = false; finish?.() }
  }, [refreshToken, registerRead])
  const read = async (name: string) => {
    setBusy(true); setError("")
    const current = combine(name)
    chooseTarget(current)
    try {
      const result = await operate<{ content: string }>({ name: "read", root, path: current })
      setContent(result.content); setEditing(true)
    } catch { setError("Only bounded UTF-8 text files are editable.") }
    finally { setBusy(false) }
  }
  const confirmation = useActionConfirmation(
    JSON.stringify([refreshToken, root, folder, listing, target, destination, content, pendingTransfer, selectedNames, copyDestination]),
    !busy,
  )
  const perform = async (operation: "mkdir"|"save"|"copy"|"copy-tree"|"move"|"delete"|"delete-tree", relative: string) => {
    if (busy || !relative) return
    const label = operation === "mkdir" ? "Create directory" : operation === "save" ? "Save text" :
      operation === "delete-tree" ? "Delete folder tree" : operation === "delete" ? "Delete file" :
      operation === "move" ? "Move" : "Copy"
    const transfer = operation === "move" || operation === "copy" || operation === "copy-tree"
    if (!await confirmation.confirm({
      title: label,
      description: "Apply " + operation + " in " + root + ": " + relative + "?" +
        (transfer ? " Destination: " + root + "/" + destination : ""),
      confirmLabel: operation === "delete-tree" ? "Continue" : label,
      destructive: operation === "delete" || operation === "delete-tree",
    })) return
    if (operation === "delete-tree" && !await confirmation.confirm({
      title: "Permanently delete folder tree",
      description: "PERMANENTLY DELETE this entire directory tree? " + root + "/" + relative,
      confirmLabel: "Delete tree",
      destructive: true,
    })) return
    setBusy(true); setNotice(""); setError("")
    try {
      try {
        await operate({ name: operation, root, path: relative,
          destination: operation === "move" || operation === "copy" || operation === "copy-tree" ? destination : undefined,
          content: operation === "save" ? content : undefined })
      } catch {
        setError(operation + " result unconfirmed. Inspect the directory before retrying.")
        return
      }
      setNotice(operation + " completed")
      setPendingTransfer(null)
      try { setListing(await browse(root, folder)) }
      catch { setError("Change acknowledged; directory refresh failed.") }
    } finally { setBusy(false) }
  }
  const upload = async (files: File[]) => {
    if (!files.length || busy || uploadJob.current || !listing) return
    const location = currentLocation.current
    const invalid = validateUploads(files, location.folder, listing)
    setNotice(""); setError("")
    if (invalid) { setError(invalid); return }
    const job: UploadJob = { stopped: false, detached: false }
    uploadJob.current = job
    listingEpoch.current++
    setBusy(true); setSelection(null); setBatchActive(files.length > 1 ? "import" : null); setBatchStopping(false)
    const imported: string[] = []
    let uncertain: string | null = null
    let readFailed: string | null = null
    try {
      for (const file of files) {
        if (job.stopped) break
        let base64: string
        try { base64 = await encodeUpload(file) }
        catch { readFailed = file.name; break }
        if (job.stopped) break
        try {
          const result = await operate<{ changed?: boolean }>({
            name: "upload", root: location.root,
            path: [location.folder, file.name].filter(Boolean).join("/"), base64,
          }, AbortSignal.timeout(30_000))
          if (result?.changed !== true) throw new Error("Unconfirmed upload")
          imported.push(file.name)
        } catch { uncertain = file.name; break }
      }
      if (job.detached) return
      const notAttempted = files.length - imported.length - (uncertain === null ? 0 : 1)
      if (files.length === 1 && imported.length === 1) setNotice("Imported " + imported[0])
      else setNotice("Imported " + imported.length + "/" + files.length + " files" +
        (imported.length ? ": " + imported.join(", ") : "") +
        (notAttempted ? ". Not attempted: " + notAttempted : "") +
        (job.stopped ? ". Import stopped." : ""))
      const failure = uncertain !== null
        ? "Upload result unconfirmed: " + uncertain + ". Inspect the directory before retrying."
        : readFailed !== null ? "File read failed: " + readFailed : ""
      if (failure) setError(failure)
      if (imported.length || uncertain !== null) {
        try {
          const data = await browse(location.root, location.folder)
          if (!job.detached) setListing(data)
        } catch {
          if (!job.detached) setError((failure ? failure + " " : "") + "Upload directory refresh failed.")
        }
      }
    } finally {
      uploadJob.current = null
      listingEpoch.current++
      if (!job.detached) {
        setBusy(false); setBatchActive(null); setBatchStopping(false)
      }
    }
  }
  const copySelected = async () => {
    if (busy || uploadJob.current || !listing || !selectedNames.length) return
    const location = currentLocation.current
    let plan: ReturnType<typeof buildCopyPlan>
    try { plan = buildCopyPlan(location.folder, copyDestination, listing.entries, selectedNames) }
    catch (e) { setError(e instanceof Error ? e.message : "Invalid copy selection"); return }
    if (!await confirmation.confirm({
      title: "Copy selected files",
      description: plan.map(item => item.source).join("\n") + "\nDestination: " + location.root + "/" + copyDestination,
      confirmLabel: "Copy files",
    })) return
    if (uploadJob.current) return
    const job: UploadJob = { stopped: false, detached: false }
    uploadJob.current = job
    listingEpoch.current++
    setBusy(true); setSelection(null); setNotice(""); setError("")
    setBatchActive("copy"); setBatchStopping(false)
    const copied: string[] = []
    let uncertain: string | null = null
    try {
      try {
        const [source, destinationListing] = await Promise.all([
          browse(location.root, location.folder), browse(location.root, copyDestination),
        ])
        checkCopyListings(plan, location.folder, copyDestination, source, destinationListing)
      } catch {
        if (!job.detached) setError("Source or destination changed or could not be verified. No files copied.")
        return
      }
      for (const item of plan) {
        if (job.stopped) break
        try {
          const result = await operate<{ changed?: boolean }>({
            name: "copy", root: location.root, path: item.source, destination: item.destination,
          }, AbortSignal.timeout(30_000))
          if (result?.changed !== true) throw new Error("Unconfirmed copy")
          copied.push(item.name)
        } catch { uncertain = item.name; break }
      }
      if (job.detached) return
      const notAttempted = plan.length - copied.length - (uncertain === null ? 0 : 1)
      setNotice("Copied " + copied.length + "/" + plan.length + " files to " + copyDestination +
        (copied.length ? ": " + copied.join(", ") : "") +
        (notAttempted ? ". Not attempted: " + notAttempted : "") + (job.stopped ? ". Copy stopped." : ""))
      if (uncertain !== null) setError("Copy result unconfirmed: " + uncertain + ". Inspect the destination before retrying.")
    } finally {
      uploadJob.current = null
      listingEpoch.current++
      if (!job.detached) { setBusy(false); setBatchActive(null); setBatchStopping(false) }
    }
  }
  const exportFile = async (name: string) => {
    setBusy(true); setError("")
    try {
      if (root === "home" && folder === "PocketHost-Backups" &&
          /^node-backup-[a-f0-9-]{36}-[a-f0-9]{64}\.tar$/.test(name)) {
        const link = document.createElement("a")
        link.href = api + "?mode=backup-download&path=" + encodeURIComponent(combine(name))
        link.download = name
        link.click()
        setNotice("Download requested for " + name)
        return
      }
      const result = await operate<{ name: string; base64: string }>({ name: "export", root, path: combine(name) })
      const binary = atob(result.base64)
      const bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
      const link = document.createElement("a")
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }))
      try { link.href = url; link.download = result.name; link.click() }
      finally { URL.revokeObjectURL(url) }
      setNotice("Exported " + result.name)
    } catch { setError("Cannot export this file.") }
    finally { setBusy(false) }
  }
  const crumbs = folder.split("/").filter(Boolean)
  return <section className="space-y-3">
    <h3 className="font-medium">Files</h3>
    <p className="text-xs text-muted-foreground">Symlinks are never followed. Deletion is permanent.</p>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
      <label htmlFor="file-location" className="text-sm">Location</label>
      <div className="relative">
        <select id="file-location" aria-label="Location"
          className="h-9 min-w-44 appearance-none rounded-md border border-input bg-background py-1.5 pl-3 pr-10 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
          value={root} disabled={busy} onChange={event => void load(event.target.value as Root, "")}>
          {(["home", "prefix", "shared"] as const).map(value => <option key={value} value={value}
            disabled={available?.find(item => item.id === value)?.available === false}>{locationLabels[value]}</option>)}
        </select>
        <ChevronDownIcon aria-hidden="true"
          className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      </div>
      <Button variant="outline" disabled={busy || !folder} onClick={() =>
        void load(root, crumbs.slice(0, -1).join("/"))}>Up</Button>
      </div>
    {quickLocations.length > 0 && <nav aria-label="Quick locations" className="flex flex-wrap items-center justify-end gap-2">
      <span className="text-xs text-muted-foreground">Quick access</span>
      {quickLocations.map(shortcut => <Button key={shortcut.root + "/" + shortcut.path}
        variant="outline" disabled={busy || checkingLocations}
        onClick={() => void load(shortcut.root, shortcut.path)}>
        <FolderIcon aria-hidden="true" className="mr-1 size-4" />
        {shortcut.label}
      </Button>)}
    </nav>}
    </div>
    <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(20rem,1fr)]">
      <div className="min-w-0 space-y-3 rounded-md border p-3">
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          {crumbs.length ? <button type="button" disabled={busy}
            className="hover:text-foreground underline-offset-4 hover:underline disabled:opacity-50"
            onClick={() => void load(root, "")}>{locationLabels[root]}</button> :
            <BreadcrumbPage>{locationLabels[root]}</BreadcrumbPage>}
        </BreadcrumbItem>
        {crumbs.map((part, index) => <React.Fragment key={index}>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            {index === crumbs.length - 1 ? <BreadcrumbPage>{part}</BreadcrumbPage> :
              <button type="button" disabled={busy}
                className="hover:text-foreground underline-offset-4 hover:underline disabled:opacity-50"
                onClick={() => void load(root, crumbs.slice(0, index + 1).join("/"))}>{part}</button>}
          </BreadcrumbItem>
        </React.Fragment>)}
      </BreadcrumbList>
    </Breadcrumb>
    <div className="max-h-96 overflow-auto rounded-md border" aria-label="Files in current directory">
      <FileListRows entries={listing?.entries ?? []} folder={folder} target={target} busy={busy}
        activeMenu={activeMenu} setActiveMenu={setActiveMenu} selected={selectedNames} onSelect={toggleCopy}
        onOpenDirectory={path => void load(root, path)} onRead={name => void read(name)} onChoose={chooseTarget}
        onExport={name => void exportFile(name)} onTransfer={stageTransfer}
        onDelete={(operation, path) => void perform(operation, path)} />
      {listing === null && !error && <ContentLoading label="Loading directory…" rows={3} className="p-3" />}
      {listing !== null && listing.entries.length === 0 && !error &&
        <p className="p-3 text-sm text-muted-foreground">No files in this directory.</p>}
      {listing?.truncated && <p className="p-2 text-xs">Directory listing limited to 300 entries.</p>}
    </div>
      </div>
      <div className="min-w-0 space-y-3 rounded-md border p-3">
        <h4 className="text-sm font-semibold">File actions</h4>
    <Input placeholder="New folder, file, or source path" aria-label="Termux file source"
      value={target} onChange={event => chooseTarget(event.target.value)} />
    <div className="flex flex-wrap items-center gap-2">
      <Button disabled={busy || !target} onClick={() => void perform("mkdir", target)}>New directory</Button>
      <label className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-sm">Import (2 MiB/file)
        <Input type="file" multiple className="max-w-full sm:w-auto" aria-label="Import Termux file" disabled={busy || !listing}
          onChange={event => { void upload(Array.from(event.target.files ?? [])); event.target.value = "" }} />
      </label>
      {batchActive && <Button variant="outline" disabled={batchStopping} onClick={() => {
        if (uploadJob.current) uploadJob.current.stopped = true
        setBatchStopping(true)
      }}>{batchActive === "import" ? (batchStopping ? "Stopping import…" : "Stop import") :
        (batchStopping ? "Stopping copy…" : "Stop copy")}</Button>}
      <Button variant="outline" disabled={!target || busy} onClick={() => {
        setPendingTransfer(null); setEditing(true)
      }}>New / Edit text file</Button>
    </div>
    {currentSelection && selectedNames.length > 0 && <div className="space-y-2 rounded-md border p-3">
      <p className="text-sm">{selectedNames.length} selected (max {maxCopyCount}, 1 MiB/file)</p>
      <Input placeholder="Destination directory" aria-label="Copy destination directory" disabled={busy}
        value={copyDestination} onChange={event => setSelection({ ...currentSelection, destination: event.target.value })} />
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || !copyDestination.trim()} onClick={() => void copySelected()}>Copy selected files</Button>
        <Button variant="outline" disabled={busy} onClick={() => setSelection(null)}>Clear selection</Button>
      </div>
    </div>}
    {pendingTransfer && <div className="space-y-2 rounded-md border p-3">
      <p className="text-sm">{
        pendingTransfer === "move" ? "Move" : pendingTransfer === "copy-tree" ? "Copy folder" : "Copy file"
      }: {root}/{target}</p>
      <Input placeholder="Destination path" aria-label="Termux destination"
        value={destination} onChange={event => setDestination(event.target.value)} />
      <div className="flex gap-2">
        <Button disabled={busy || !target || !destination.trim()} onClick={() =>
          pendingTransfer && void perform(pendingTransfer, target)}>
          {pendingTransfer === "move" ? "Move" : "Copy"}
        </Button>
        <Button variant="outline" disabled={busy}
          onClick={() => setPendingTransfer(null)}>Cancel</Button>
      </div>
    </div>}
    {editing && <div className="space-y-2">
      <p className="text-sm">Text editor: {target || "(choose file)"}</p>
      <Textarea aria-label="Termux text editor" rows={9} value={content}
        onChange={event => setContent(event.target.value)} />
      <Button disabled={!target || busy} onClick={() => void perform("save", target)}>Save text</Button>
    </div>}
      </div>
    </div>
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {confirmation.dialog}
  </section>
}
