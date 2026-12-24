import { WorkspaceCard } from "@/components/project-workspace"
import { Button } from "@/components/ui/button"
import { CodeTextarea } from "@/components/project-code-textarea"
import type { FleetSite } from "@/lib/site-fleet-schema"
import { maxStarterHtml } from "./site-client"

export function SiteQuickHtml({ site, busy, outcomeUnknown, htmlLoading,
  editorVisible, editorReady, editorRelease, html, setHtml, toggleHtmlEditor, publishHtml }: {
  site: FleetSite; busy: boolean; outcomeUnknown: boolean
  htmlLoading: boolean; editorVisible: boolean; editorReady: boolean; editorRelease: string | null | undefined
  html: string; setHtml: (value: string) => void; toggleHtmlEditor: () => void; publishHtml: () => void
}) {
  return <WorkspaceCard title="Quick HTML website">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p className="text-xs text-muted-foreground">
          Edit index.html → Deploy HTML → Start → Open hosted site.
          Each deployment creates a version you can roll back to.
        </p>
      </div>
      <Button variant="outline" className="min-w-40"
        disabled={busy || outcomeUnknown || site.state === "unknown" || site.fileCount > 1}
        onClick={toggleHtmlEditor}>
        {htmlLoading ? "Cancel HTML read" : editorVisible ? "Hide HTML editor" :
          site.activeRelease ? "Edit current HTML" : "Edit starter HTML"}
      </Button>
    </div>
    {site.fileCount > 1 && <p className="text-xs text-muted-foreground">
      The quick editor is for single-file HTML sites. Existing multi-file releases are left unchanged.
    </p>}
    {editorVisible && htmlLoading && <p role="status" className="sr-only">Loading active index.html…</p>}
    {editorReady && <div className="space-y-2">
      <label className="block text-xs font-medium" htmlFor={site.id + "-html"}>
        index.html source
      </label>
      <p className="text-xs text-muted-foreground">
        {editorRelease ? "Editing active release " + editorRelease.slice(0, 12) + "…" : "Editing new starter page"}
      </p>
      <CodeTextarea id={site.id + "-html"} rows={11} maxLength={maxStarterHtml}
        value={html} onChange={event => setHtml(event.target.value)}
        disabled={busy || outcomeUnknown || site.state === "unknown"}
      />
      <p className="text-xs text-muted-foreground">
        One static index.html, maximum 32 KiB. Deployment does not start a stopped site or change Public access settings.
      </p>
      <Button disabled={busy || outcomeUnknown || !editorReady || site.state === "unknown" || !html.trim() ||
        new TextEncoder().encode(html).length > maxStarterHtml}
        onClick={publishHtml}>
        Deploy HTML
      </Button>
    </div>}
  </WorkspaceCard>
}
