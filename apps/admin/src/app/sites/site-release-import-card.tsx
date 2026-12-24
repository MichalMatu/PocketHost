import { useRef, useState, type ReactNode } from "react"
import { FileArchive, Upload } from "lucide-react"
import { WorkspaceCard } from "@/components/project-workspace"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { inspectInitialStaticZip, validateStaticFolderSelection } from "./site-client"

type Selection = { kind: "zip"; file: File } | { kind: "folder"; files: File[] }

export function SiteReleaseImportCard({ siteId, disabled, hasRelease, onZip, onFolder, github }: {
  siteId: string
  disabled: boolean
  hasRelease: boolean
  onZip: (file: File) => void
  onFolder: (files: File[]) => void
  github: ReactNode
}) {
  const [method, setMethod] = useState("")
  const [selection, setSelection] = useState<Selection | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const sequence = useRef(0)
  const clear = () => {
    sequence.current += 1
    setSelection(null); setError(null); setChecking(false)
  }
  return (
    <WorkspaceCard title={hasRelease ? "Update website" : "Add website files"}
      description={hasRelease ? "Deploy a new version. The previous release is retained for rollback." : "Choose the files for your first release."}>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor={siteId + "-update-source"}>Source</label>
        <Select value={method} onValueChange={value => { clear(); setMethod(value ?? "") }} disabled={disabled}>
          <SelectTrigger id={siteId + "-update-source"} className="w-full"><SelectValue placeholder="Choose source" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="folder">Upload folder</SelectItem>
            <SelectItem value="zip">Upload ZIP</SelectItem>
            <SelectItem value="github">GitHub repository</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {method === "zip" && <div className="space-y-2">
        <label className="flex items-center gap-2 text-sm font-medium" htmlFor={siteId + "-zip"}>
          <FileArchive className="size-4" /> ZIP file
        </label>
        <Input id={siteId + "-zip"} type="file" accept=".zip,application/zip" disabled={disabled}
          onChange={async event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ""
            if (!file || disabled) return
            clear()
            const request = sequence.current
            setChecking(true)
            let invalid: string | null
            try { invalid = await inspectInitialStaticZip(file) }
            catch { invalid = "Could not read the selected ZIP." }
            if (request !== sequence.current) return
            setChecking(false)
            if (invalid) setError(invalid)
            else setSelection({ kind: "zip", file })
          }} />
        <p className="text-xs text-muted-foreground">Up to 9 MiB compressed; include index.html.</p>
      </div>}
      {method === "folder" && <div className="space-y-2">
        <label className="flex items-center gap-2 text-sm font-medium" htmlFor={siteId + "-folder"}>
          <Upload className="size-4" /> Upload folder
        </label>
        <Input ref={input => { input?.setAttribute("webkitdirectory", ""); input?.setAttribute("directory", "") }}
          id={siteId + "-folder"} type="file" multiple disabled={disabled}
          onChange={event => {
            const files = Array.from(event.currentTarget.files ?? [])
            event.currentTarget.value = ""
            if (!files.length || disabled) return
            clear()
            const invalid = validateStaticFolderSelection(files)
            if (invalid) setError(invalid)
            else setSelection({ kind: "folder", files })
          }} />
        <p className="text-xs text-muted-foreground">Choose the folder containing index.html and its assets.</p>
      </div>}
      {checking && <p role="status" className="text-sm text-muted-foreground">Checking ZIP…</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {selection && <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm break-all">{selection.kind === "zip" ? selection.file.name : selection.files.length + " files selected"} · Ready to deploy</p>
          <Button variant="outline" disabled={disabled} onClick={clear}>Clear selection</Button>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button disabled={disabled || checking} onClick={() => selection.kind === "zip" ? onZip(selection.file) : onFolder(selection.files)}>Deploy release</Button>
        </div>
      </div>}
      {method === "github" && github}
    </WorkspaceCard>
  )
}
