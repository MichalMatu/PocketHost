import { usePageReadRegistration } from "@/contexts/page-read-context"
import * as React from "react"
import { ContentLoading } from "@/components/content-loading"
import { Button } from "@/components/ui/button"
import { useActionConfirmation } from "@/components/action-confirmation"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ChevronDownIcon, FileIcon, FileTextIcon, FolderIcon, LinkIcon, MoreHorizontalIcon } from "lucide-react"

type Root = "home" | "prefix" | "shared"
type Entry = { name: string; kind: "file" | "directory" | "link" | "other"; bytes: number }
type Listing = { path: string; entries: Entry[]; truncated: boolean }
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
const maxUploadFile = 2 * 1024 * 1024
const maxUploadBatch = 8 * 1024 * 1024
const maxUploadCount = 10
type UploadJob = { stopped: boolean; detached: boolean }

function validateUploads(files: File[], folder: string, listing: Listing | null): string | null {
  if (files.length > maxUploadCount) return "Maximum 10 files per import."
  const names = new Set<string>()
  let total = 0
  for (const file of files) {
    const name = file.name
    const relative = [folder, name].filter(Boolean).join("/")
    if (!name || name === "." || name === ".." || name.length > 255 ||
      name.includes("/") || name.includes("\\") || name.includes("\0") ||
      relative.length > 1024 || relative.split("/").length > 32)
      return "Invalid upload filename."
    const key = name.toLowerCase()
    if (names.has(key)) return "Duplicate filenames in import."
    names.add(key)
    if (listing?.entries.some(entry => entry.name === name)) return "Destination already exists: " + name
    if (file.size > maxUploadFile) return "Maximum file upload is 2 MiB."
    total += file.size
    if (total > maxUploadBatch) return "Maximum total import is 8 MiB."
  }
  return null
}

async function encodeUpload(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error("File read failed"))
    reader.onabort = () => reject(new Error("File read canceled"))
    reader.onload = () => typeof reader.result === "string" && reader.result.includes(",")
      ? resolve(reader.result.slice(reader.result.indexOf(",") + 1))
      : reject(new Error("File data missing"))
    reader.readAsDataURL(file)
  })
}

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
  const [batchActive, setBatchActive] = React.useState(false)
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
    setBusy(true); setError("")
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
    JSON.stringify([refreshToken, root, folder, listing, target, destination, content, pendingTransfer]),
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
    setBusy(true); setBatchActive(files.length > 1); setBatchStopping(false)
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
        setBusy(false); setBatchActive(false); setBatchStopping(false)
      }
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
      {listing?.entries.map(item => {
        const relative = combine(item.name)
        const navigable = item.kind === "directory" || item.kind === "file"
        return <div key={item.name} className={"flex items-center gap-1 border-b px-1 py-0.5 last:border-b-0 " +
          (target === relative ? "bg-accent/60" : "hover:bg-accent/30")}
          onContextMenu={event => {
            if (!navigable || busy) return
            event.preventDefault()
            setActiveMenu(item.name)
          }}>
          {navigable ? <button type="button" disabled={busy}
            aria-label={item.kind === "directory" ? "Open folder " + item.name : "Open file " + item.name}
            className="flex min-w-0 flex-1 items-center gap-2 rounded px-2 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
            onClick={() => item.kind === "directory" ? void load(root, relative) : void read(item.name)}>
            {item.kind === "directory" ? <FolderIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /> :
              <FileTextIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
            <span className="break-all">{item.name}{item.kind === "file" ? " (" + item.bytes + " B)" : ""}</span>
          </button> :
            <div className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-sm text-muted-foreground">
              {item.kind === "link" ? <LinkIcon className="size-4 shrink-0" aria-hidden="true" /> :
                <FileIcon className="size-4 shrink-0" aria-hidden="true" />}
              <span className="break-all">{item.name} ({item.kind})</span>
            </div>}
          {navigable && <DropdownMenu open={activeMenu === item.name}
            onOpenChange={open => setActiveMenu(open ? item.name : null)}>
            <DropdownMenuTrigger type="button" disabled={busy}
              aria-label={"Actions for " + item.name}
              className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50">
              <MoreHorizontalIcon className="size-4" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {item.kind === "directory" && <DropdownMenuItem onClick={() => chooseTarget(relative)}>
                Select folder
              </DropdownMenuItem>}
              {item.kind === "file" && <DropdownMenuItem onClick={() => void exportFile(item.name)}>
                Download
              </DropdownMenuItem>}
              <DropdownMenuItem onClick={() => stageTransfer(item.kind === "directory" ? "copy-tree" : "copy", relative)}>
                Copy to…
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => stageTransfer("move", relative)}>
                Move to…
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() =>
                void perform(item.kind === "directory" ? "delete-tree" : "delete", relative)}>
                {item.kind === "directory" ? "Delete folder tree" : "Delete file"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>}
        </div>
      })}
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
      }}>{batchStopping ? "Stopping import…" : "Stop import"}</Button>}
      <Button variant="outline" disabled={!target || busy} onClick={() => {
        setPendingTransfer(null); setEditing(true)
      }}>New / Edit text file</Button>
    </div>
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
