import * as React from "react"
import { FolderOpen } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { SiteStarterEditor } from "./site-starter-editor"
import type { useOwnedSiteCreation } from "./use-owned-site-creation"

type Props = {
  creation: ReturnType<typeof useOwnedSiteCreation>
  sitesCount: number
  loading: boolean
  error: string | null
  back?: React.ReactNode
  feedback?: React.ReactNode
}

/** Presentational Static Hosting create/import form; the hook owns validation and writes. */
export function SiteCreationForm({ creation, sitesCount, loading, error, back, feedback }: Props) {
  const {
    name, setName, initialZip, setInitialZip, initialFolder, setInitialFolder,
    source, chooseSource, sourceReady, starterKind, starterFiles, chooseStarter, editStarterFile,
    initialZipInput, initialFolderInput, clearInitialZip, clearInitialFolder,
    creating, inputError, setInputError,
    setNotice, createSite,
  } = creation
  React.useEffect(() => {
    initialFolderInput.current?.setAttribute("webkitdirectory", "")
    initialFolderInput.current?.setAttribute("directory", "")
  }, [initialFolderInput, source])

  const cannotSubmit = creating || loading || error !== null || sitesCount >= 8 ||
    name.trim().length < 2 || !sourceReady

  return (
    <Card>
      <CardHeader>
        <CardTitle><h2>New hosted site</h2></CardTitle>
        {back && <CardAction>{back}</CardAction>}
        <CardDescription>
          HTML, CSS and JavaScript{!error && <> · <span role={loading ? "status" : undefined}>
            {loading ? "Reading owned site inventory…" : sitesCount === 0 ? "No static sites yet." : sitesCount + " of 8 sites"}
          </span></>}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {feedback}
        <form onSubmit={createSite} aria-busy={creating} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="new-owned-site" className="text-sm font-medium">Site name</label>
            <Input id="new-owned-site" value={name}
              disabled={creating || loading}
              onChange={event => {
                setName(event.target.value)
                setInputError(null)
              }}
              placeholder="My first site" minLength={2} maxLength={60} required />
          </div>
          {creating && <p role="status" className="sr-only">
            Creating the site and checking its release and runtime status…
          </p>}
          <div className="space-y-1">
            <label htmlFor="site-source" className="text-sm font-medium">Source</label>
            <select id="site-source" className="w-full rounded-md border bg-background p-2 text-sm"
              disabled={creating || loading} value={source}
              onChange={event => {
                const next = event.currentTarget.value
                if (next === "zip" || next === "folder" || next === "starter" || next === "empty")
                  chooseSource(next)
              }}>
              <option value="zip">Import ZIP</option>
              <option value="folder">Import folder</option>
              <option value="starter">Starter template</option>
              <option value="empty">Empty project</option>
            </select>
          </div>
          {source === "zip" && <div className="space-y-1">
            <label htmlFor="initial-owned-site-zip" className="text-sm font-medium">ZIP file</label>
            <Input id="initial-owned-site-zip" type="file" ref={initialZipInput}
              accept=".zip,application/zip" disabled={creating || loading}
              onChange={event => {
                setInitialZip(event.currentTarget.files?.[0] ?? null)
                setInputError(null)
              }} />
            <p className="text-xs text-muted-foreground">Up to 9 MiB compressed; include index.html.</p>
          </div>}
          {source === "folder" && <div className="space-y-1">
            <label htmlFor="initial-owned-site-folder" className="text-sm font-medium">Folder</label>
            <Input id="initial-owned-site-folder" type="file" multiple ref={initialFolderInput}
              disabled={creating || loading}
              onChange={event => {
                setInitialFolder(Array.from(event.currentTarget.files ?? []))
                setInputError(null)
              }} />
            <p className="text-xs text-muted-foreground">
              Include index.html. Up to 100 files, 2 MiB each, 8 MiB total.
            </p>
          </div>}
          {((source === "zip" && initialZip !== null) || (source === "folder" && initialFolder.length > 0)) && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-xs text-muted-foreground">
                {source === "zip" && initialZip ? "Selected ZIP: " + initialZip.name :
                  initialFolder.length === 1 ? "Selected folder: 1 file" :
                    "Selected folder: " + initialFolder.length + " files"}
              </p>
              <Button type="button" variant="outline" size="sm" disabled={creating || loading}
                onClick={() => {
                  clearInitialZip()
                  clearInitialFolder()
                  setInputError(null)
                  setNotice(null)
                }}>Clear selected import</Button>
            </div>
          )}
          {source === "starter" && <SiteStarterEditor kind={starterKind} files={starterFiles}
            onKind={chooseStarter} onEdit={editStarterFile} disabled={creating || loading} />}
          {inputError && <p role="alert" className="text-destructive text-sm">{inputError}</p>}
          {source !== "empty" && <p className="text-sm text-muted-foreground">
            Start makes the site available on the local network only. Public access is separate.
          </p>}
          <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
            {source !== "empty" && <Button type="submit" data-start="true" className="w-full sm:w-auto"
              disabled={cannotSubmit}>Create and start</Button>}
            <Button type="submit" className="w-full sm:w-auto" variant={source === "empty" ? "default" : "outline"}
              disabled={cannotSubmit}>
              <FolderOpen /> {source === "zip" ? "Create and import ZIP" :
                source === "folder" ? "Create and import folder" :
                source === "starter" ? "Create with template" : "Create site"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
