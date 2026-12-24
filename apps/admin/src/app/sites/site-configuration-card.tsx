import { useEffect, useState } from "react"
import { z } from "zod"
import { WorkspaceCard } from "@/components/project-workspace"
import { CodeTextarea } from "@/components/project-code-textarea"
import { Button } from "@/components/ui/button"
import { HostingLoading } from "@/components/hosting-loading"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { FleetSite } from "@/lib/site-fleet-schema"
import { endpoint, readSignal } from "./site-client"

const reviewSchema = z.object({
  release: z.string().regex(/^r-[a-f0-9]{32}$/),
  templates: z.array(z.object({ source: z.string().min(1).max(180), target: z.string().min(1).max(180), content: z.string().max(32768) }).strict()).max(8),
}).strict()
type Review = z.infer<typeof reviewSchema>
const bytes = (value: string) => new TextEncoder().encode(value).length

export function SiteConfigurationCard({ site, disabled, setup = false, onApply, onStart, onExit }: {
  site: FleetSite
  disabled: boolean
  setup?: boolean
  onApply: (template: string, target: string, content: string) => void
  onStart?: () => void
  onExit?: () => void
}) {
  const [review, setReview] = useState<Review | null>(null)
  const [error, setError] = useState("")
  const [attempt, setAttempt] = useState(0)
  const [selected, setSelected] = useState("")
  const [content, setContent] = useState("")
  const [editing, setEditing] = useState(false)
  useEffect(() => {
    if (!site.activeRelease || site.state === "unknown") return
    const request = new AbortController()
    void Promise.resolve().then(async () => {
      if (request.signal.aborted) return
      setError(""); setReview(null); setSelected(""); setEditing(false)
      const response = await fetch(endpoint + "/" + site.id + "/files?configuration=1", {
        credentials: "same-origin", cache: "no-store", signal: readSignal(request.signal),
      })
      if (!response.ok) throw Error()
      const current = reviewSchema.parse(await response.json())
      if (current.release !== site.activeRelease) throw Error()
      if (!request.signal.aborted) {
        setReview(current)
        if (current.templates.length === 1) {
          setSelected(current.templates[0].source)
          setContent(current.templates[0].content)
        }
      }
    }).catch(() => { if (!request.signal.aborted) setError("Could not check configuration templates. Retry before starting.") })
    return () => request.abort()
  }, [site.id, site.activeRelease, site.state, attempt])
  const ready = review?.release === site.activeRelease && review !== null
  const proposals = ready ? review.templates : []
  const template = proposals.find(item => item.source === selected)
  if (!site.activeRelease) return null
  if (!setup && (!ready && !error || ready && !proposals.length)) return null
  return <WorkspaceCard title={setup ? "Configure website" : "Configuration"}
    description={setup ? "Step 2 of 3 · Review configuration before starting" : "Create missing configuration files from the imported templates."}>
    <p className="text-sm font-medium">{site.name}</p>
    {!ready && !error && <HostingLoading label="Checking configuration templates…" />}
    {error && <div className="space-y-2"><p role="alert" className="text-sm text-destructive">{error}</p>
      <Button variant="outline" disabled={disabled} onClick={() => setAttempt(value => value + 1)}>Retry check</Button></div>}
    {ready && !proposals.length && <p className="text-sm text-muted-foreground">No missing configuration templates detected.</p>}
    {ready && proposals.length > 0 && <>
      <p className="text-sm text-muted-foreground">Configuration templates were found. Use the defaults or edit them before creating the file. Existing files are never overwritten.</p>
      {proposals.length > 1 && <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor={site.id + "-configuration-template"}>Configuration file</label>
        <Select disabled={disabled} value={selected} onValueChange={value => {
          const next = proposals.find(item => item.source === value)
          if (next) { setSelected(next.source); setContent(next.content); setEditing(false) }
        }}>
          <SelectTrigger id={site.id + "-configuration-template"} className="w-full"><SelectValue placeholder="Choose template" /></SelectTrigger>
          <SelectContent>{proposals.map(item => <SelectItem key={item.source} value={item.source}>{item.target}</SelectItem>)}</SelectContent>
        </Select>
      </div>}
      {template && <div className="space-y-3">
        <div className="text-sm"><p className="font-medium break-all">{template.target}</p><p className="text-muted-foreground break-all">From {template.source}</p></div>
        {editing && <CodeTextarea aria-label={"Edit " + template.target} rows={10} value={content}
          disabled={disabled} onChange={event => setContent(event.target.value)} maxLength={32768} />}
        <div className="flex flex-wrap gap-2">
          <Button disabled={disabled || !content.trim() || bytes(content) > 32768 || content.includes("\0")}
            onClick={() => onApply(template.source, template.target, content)}>{editing ? "Save configuration" : "Use default configuration"}</Button>
          <Button variant="outline" disabled={disabled} onClick={() => { setEditing(!editing); setContent(template.content) }}>{editing ? "Reset to default" : "Edit configuration"}</Button>
        </div>
      </div>}
    </>}
    {setup && <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
      <Button variant="outline" disabled={disabled} onClick={onExit}>Exit setup</Button>
      <Button variant={proposals.length ? "outline" : "default"} disabled={disabled || !ready} onClick={onStart}>
        {proposals.length ? "Start without applying templates" : "Start website"}
      </Button>
    </div>}
  </WorkspaceCard>
}
