import * as React from "react"
import { FolderOpen } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { CodeTextarea } from "@/components/project-code-textarea"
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
    source, chooseSource, sourceReady, initialHtml, setInitialHtml, starterKind, chooseStarter,
    initialZipInput, initialFolderInput, clearInitialZip, clearInitialFolder,
    creating, inputError, setInputError,
    setNotice, createSite,
  } = creation
  React.useEffect(() => {
    initialFolderInput.current?.setAttribute("webkitdirectory", "")
    initialFolderInput.current?.setAttribute("directory", "")
  }, [initialFolderInput, source])

  return (
    <Card>
      <CardHeader>
        <CardTitle><h2>New hosted site</h2></CardTitle>
        {back && <CardAction>{back}</CardAction>}
        <CardDescription>HTML, CSS and JavaScript.</CardDescription>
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
          {creating && <p role="status" className="text-sm text-muted-foreground">
            Creating site and verifying readback…
          </p>}
          <fieldset disabled={creating || loading} className="space-y-2">
            <legend className="text-sm font-medium">Source</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {([
                ["zip", "Import ZIP"],
                ["folder", "Import folder"],
                ["starter", "Starter template"],
                ["empty", "Empty project"],
              ] as const).map(([value, label]) => (
                <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                  <input type="radio" name="site-source" className="size-4"
                    checked={source === value} onChange={() => chooseSource(value)} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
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
          {source === "starter" && <div className="space-y-2">
            <label className="grid gap-1 text-sm">Template
              <select className="rounded-md border bg-background p-2"
                disabled={creating || loading} value={starterKind}
                onChange={event => chooseStarter(event.target.value === "html-css" ? "html-css" : "html")}>
                <option value="html">Single HTML file</option>
                <option value="html-css">HTML + CSS files</option>
              </select>
            </label>
            {starterKind === "html-css" && <p className="text-xs text-muted-foreground">
              Includes index.html and style.css. Changing the template resets the sample HTML.
            </p>}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="initial-owned-site-html" className="text-xs font-medium">
                Initial HTML
              </label>
              <Button type="button" variant="outline" size="sm"
                disabled={creating || loading}
                onClick={() => {
                  chooseStarter(starterKind)
                }}>
                Reset sample HTML
              </Button>
            </div>
            <CodeTextarea id="initial-owned-site-html" rows={9}
              spellCheck={false}
              disabled={creating || loading}
              value={initialHtml}
              onChange={event => {
                setInitialHtml(event.currentTarget.value)
                setInputError(null)
              }} />
            <p className="text-xs text-muted-foreground">
              UTF-8 HTML, maximum 32 KiB. Your changes are included in the first immutable release.
            </p>
          </div>}
          {inputError && <p role="alert" className="text-destructive text-sm">{inputError}</p>}
          <div className="flex justify-end border-t pt-3">
            <Button type="submit" className="w-full sm:w-auto"
              disabled={creating || loading || error !== null || sitesCount >= 8 || name.trim().length < 2 || !sourceReady}>
              <FolderOpen /> {source === "zip" ? "Create and import ZIP" :
                source === "folder" ? "Create and import folder" :
                source === "starter" ? "Create with starter HTML" : "Create site"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
