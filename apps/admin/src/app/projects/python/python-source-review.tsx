import { useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { GitHubAccountPanel } from "@/app/settings/platform/github-account-panel"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { previewPythonSource, type PythonSourcePreview, type PythonSourceSelection, type PythonProject, type PythonCatalog } from "./python-project-client"
import { PythonStageForm } from "./python-stage-form"

export function PythonSourceReview({ initial, token, enabled, project, onStaged, onBusy }: {
  initial: PythonSourceSelection | null; token: string; enabled: boolean
  project?: PythonProject; onStaged?: (catalog: PythonCatalog) => void
  onBusy?: (busy: boolean) => void
}) {
  const navigate = useNavigate()
  const [selection, setSelection] = useState(initial)
  const [preview, setPreview] = useState<PythonSourcePreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [staging, setStaging] = useState(false)
  const [error, setError] = useState("")
  const flight = useRef(false)
  const review = async () => {
    if (!selection || !enabled || flight.current) return
    flight.current = true
    setBusy(true)
    setPreview(null)
    setError("")
    try {
      setPreview(await previewPythonSource(selection, token))
    } catch {
      setError("Python source review could not be confirmed.")
    } finally {
      flight.current = false
      setBusy(false)
    }
  }
  return <Card>
    <CardHeader><CardTitle><h2>Python source</h2></CardTitle></CardHeader>
    <CardContent className="space-y-3">
      {!selection && enabled && <GitHubAccountPanel refreshToken={0} onboarding
        onManageConnection={() => navigate("/settings/platform")}
        onSelectPython={value => { setSelection(value); setPreview(null); setError("") }} />}
      {selection && <>
        <p className="text-sm break-all">{selection.repository} · {selection.directory || "/"} · {selection.commit}</p>
        <div className="flex flex-wrap gap-2">
          <Button disabled={!enabled || busy || staging} onClick={() => void review()}>Review Python source</Button>
          <Button variant="outline" disabled={busy || staging} onClick={() => {
            setSelection(null); setPreview(null); setError("")
          }}>Change source</Button>
        </div>
      </>}
      {busy && <p role="status" className="text-sm text-muted-foreground">Reviewing pinned source…</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {preview && <section aria-label="Python source review" className="space-y-2">
        <p className="text-sm">{preview.paths.length} source files · {preview.bytes} bytes</p>
        {preview.plan ? <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="text-muted-foreground">Entrypoint</dt><dd>{preview.plan.entrypoint ?? "Review required"}</dd></div>
          <div><dt className="text-muted-foreground">Requirements</dt><dd>{preview.plan.requirementsFile ?? "Review required"}</dd></div>
          <div><dt className="text-muted-foreground">Frontend</dt><dd>{preview.plan.frontend?.directory ?? "Not detected"}</dd></div>
          <div><dt className="text-muted-foreground">Frontend lock</dt><dd>{preview.plan.frontend ? preview.plan.frontend.npmLock ? "npm lock found" : "Review required" : "Not applicable"}</dd></div>
          {preview.frontendBuild && <div><dt className="text-muted-foreground">Build script</dt><dd className="break-all">{preview.frontendBuild}</dd></div>}
        </dl> : <p className="text-sm">No supported Python source markers detected.</p>}
        {preview.plan?.issues.map(issue => <p key={issue} className="text-sm text-muted-foreground">{issue}</p>)}
        <p className="text-sm text-muted-foreground">Review only. No source staged, dependencies installed or application started.</p>
        {project && onStaged && <PythonStageForm project={project} preview={preview} token={token}
          enabled={enabled && !busy} onStaged={onStaged} onBusy={value => { setStaging(value); onBusy?.(value) }} />}
      </section>}
    </CardContent>
  </Card>
}
