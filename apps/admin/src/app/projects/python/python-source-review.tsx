import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { GitHubAccountPanel } from "@/app/settings/platform/github-account-panel"
import { Button } from "@/components/ui/button"
import { WorkspaceCard } from "@/components/project-workspace"
import { HostingLoading } from "@/components/hosting-loading"
import { previewPythonSource, readPythonRelease, type PythonDeploymentRelease, type PythonSourcePreview, type PythonSourceSelection, type PythonProject, type PythonCatalog } from "./python-project-client"
import { PythonStageForm } from "./python-stage-form"

export function PythonSourceReview({ initial, token, enabled, project, onStaged, onBusy, onUncertain, refreshVersion = 0 }: {
  initial: PythonSourceSelection | null; token: string; enabled: boolean
  project?: PythonProject; onStaged?: (catalog: PythonCatalog) => void
  onBusy?: (busy: boolean) => void; onUncertain?: () => void; refreshVersion?: number
}) {
  const navigate = useNavigate()
  const [selection, setSelection] = useState(initial)
  const [choosing, setChoosing] = useState(!project?.candidateRelease)
  const [saved, setSaved] = useState<{ key: string; detail: PythonDeploymentRelease | null } | null>(null)
  const id = project?.id
  const candidate = project?.candidateRelease
  const savedKey = JSON.stringify([id, candidate, token, refreshVersion])
  const savedDetail = saved?.key === savedKey ? saved.detail : null
  useEffect(() => {
    if (!id || !candidate || choosing || !enabled) return
    let current = true
    void readPythonRelease(id, candidate, token).then(detail => {
      if (current) setSaved({ key: savedKey, detail })
    }).catch(() => { if (current) setSaved({ key: savedKey, detail: null }) })
    return () => { current = false }
  }, [id, candidate, token, savedKey, choosing, enabled])
  const [result, setResult] = useState<{ key: string; preview: PythonSourcePreview | null } | null>(null)
  const [revision, setRevision] = useState(0)
  const [staging, setStaging] = useState(false)
  const key = JSON.stringify([selection, token, revision])
  const preview = result?.key === key ? result.preview : null
  const pending = Boolean(selection && enabled && result?.key !== key)
  const error = result?.key === key && !result.preview
  useEffect(() => {
    if (!selection || !enabled || result?.key === key) return
    let current = true
    void Promise.resolve().then(async () => {
      if (!current) return
      const value = await previewPythonSource(selection, token)
      if (current) setResult({ key, preview: value })
    }).catch(() => {
      if (current) setResult({ key, preview: null })
    })
    return () => { current = false }
  }, [selection, enabled, token, key, result?.key])
  if (candidate && !choosing) return <WorkspaceCard title="Source files" description="Staged candidate — not necessarily live"
    action={<Button variant="outline" disabled={!enabled} onClick={() => setChoosing(true)}>Change source</Button>}>
    {!enabled ? <p className="text-sm text-muted-foreground">Source unavailable while access or state is being verified.</p> :
      saved?.key !== savedKey ? <HostingLoading label="Loading staged source…" panel /> :
      !savedDetail ? <p role="alert" className="text-sm text-destructive">Staged source could not be verified. Refresh to inspect.</p> :
      <dl className="grid gap-3 text-sm sm:grid-cols-2" aria-label="Staged source">
        <div><dt className="text-muted-foreground">Repository</dt><dd className="break-all">{savedDetail.repository}</dd></div>
        <div><dt className="text-muted-foreground">Commit</dt><dd className="break-all">{savedDetail.commit}</dd></div>
        <div><dt className="text-muted-foreground">Directory</dt><dd>{savedDetail.directory || "/"}</dd></div>
        <div><dt className="text-muted-foreground">Entrypoint</dt><dd>{savedDetail.source.entrypoint}</dd></div>
        <div><dt className="text-muted-foreground">Requirements</dt><dd>{savedDetail.source.requirementsFile ?? "None"}</dd></div>
        <div><dt className="text-muted-foreground">Frontend</dt><dd>{savedDetail.source.frontendDirectory ?? "None"}</dd></div>
      </dl>}
  </WorkspaceCard>
  return <WorkspaceCard title="Source files" description={!candidate ? "Select a GitHub repository to continue setup." : "Select a new source to stage an update."}
    action={candidate && <Button variant="outline" disabled={!enabled || staging} onClick={() => {
      setSelection(null); setResult(null); setSaved(null); setChoosing(false)
    }}>Cancel source change</Button>}>
      {!selection && enabled && <GitHubAccountPanel refreshToken={0} onboarding autoLoadRepositories
        onManageConnection={() => navigate("/settings/platform")}
        onSelectPython={value => { setSelection(value); setResult(null) }} />}
      {selection && <>
        <p className="text-sm break-all">{selection.repository} · {selection.directory || "/"} · {selection.commit.slice(0, 12)}</p>
        <div className="flex flex-wrap gap-2">
          {error && <Button disabled={!enabled || staging} onClick={() => setRevision(value => value + 1)}>Retry source review</Button>}
          <Button variant="outline" disabled={!enabled || staging} onClick={() => {
            setSelection(null); setResult(null)
          }}>Change source</Button>
        </div>
      </>}
      {pending && <HostingLoading label="Reviewing pinned source…" />}
      {error && <p role="alert" className="text-sm text-destructive">Python source review could not be confirmed.</p>}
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
        {project && onStaged && <PythonStageForm key={key} project={project} preview={preview} token={token}
          enabled={enabled && !pending} onStaged={onStaged} onUncertain={onUncertain} onBusy={value => { setStaging(value); onBusy?.(value) }} />}
      </section>}
  </WorkspaceCard>
}
