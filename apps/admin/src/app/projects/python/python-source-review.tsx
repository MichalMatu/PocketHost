import { useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { GitHubAccountPanel, readGitHubBranches } from "@/app/settings/platform/github-account-panel"
import { Button } from "@/components/ui/button"
import { WorkspaceCard } from "@/components/project-workspace"
import { HostingLoading } from "@/components/hosting-loading"
import { previewPythonSource, readPythonRelease, type PythonDeploymentRelease, type PythonSourcePreview, type PythonSourceSelection, type PythonProject, type PythonCatalog } from "./python-project-client"
import { PythonStageForm } from "./python-stage-form"

function PythonGitHubUpdate({ source, onReview }: {
  source: PythonDeploymentRelease; onReview: (selection: PythonSourceSelection) => void
}) {
  const [inventory, setInventory] = useState<Awaited<ReturnType<typeof readGitHubBranches>> | null>(null)
  const [branch, setBranch] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const flight = useRef<AbortController | null>(null)
  useEffect(() => () => flight.current?.abort(), [])
  const check = async () => {
    if (flight.current) return
    const controller = new AbortController()
    flight.current = controller
    setBusy(true); setError(false); setInventory(null); setBranch("")
    try {
      const next = await readGitHubBranches(source.repository, controller.signal)
      if (!controller.signal.aborted) setInventory(next)
    } catch {
      if (!controller.signal.aborted) setError(true)
    } finally {
      if (flight.current === controller) flight.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  const commit = inventory?.branches.find(item => item.name === branch)?.commit
  return <section aria-label="GitHub update" className="space-y-2">
    <Button variant="outline" disabled={busy} onClick={() => void check()}>Check GitHub updates</Button>
    {busy && <HostingLoading label="Reading GitHub branches…" />}
    {error && <p role="alert" className="text-sm text-destructive">GitHub update check unavailable.</p>}
    {inventory && <>
      <label className="grid gap-1 text-sm">Branch
        <select className="w-full rounded-md border bg-background p-2 text-sm" value={branch}
          onChange={event => setBranch(event.currentTarget.value)}>
          <option value="">Select branch</option>
          {inventory.branches.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
        </select>
      </label>
      {!inventory.complete && <p className="text-xs text-muted-foreground">Partial branch list.</p>}
      {inventory.branches.length === 0 && <p className="text-sm">No branches available.</p>}
      {commit && (commit === source.commit ? <p role="status" className="text-sm">Selected branch matches the staged commit.</p> :
        <>
          <p className="text-sm">Different commit: {commit.slice(0, 12)}</p>
          <Button variant="outline" onClick={() => onReview({ repository: source.repository, directory: source.directory, commit })}>Review update</Button>
          <p className="text-xs text-muted-foreground">Review configuration again before staging. No automatic deployment.</p>
        </>)}
    </>}
  </section>
}

export function PythonSourceReview({ initial, token, enabled, project, onStaged, onBusy, onUncertain, refreshVersion = 0 }: {
  initial: PythonSourceSelection | null; token: string; enabled: boolean
  project?: PythonProject; onStaged?: (catalog: PythonCatalog, started?: boolean) => void
  onBusy?: (busy: boolean) => void; onUncertain?: () => void; refreshVersion?: number
}) {
  const navigate = useNavigate()
  const [selection, setSelection] = useState(initial)
  const [choosing, setChoosing] = useState(!project?.candidateRelease)
  const [savedAttempt, setSavedAttempt] = useState(0)
  const [saved, setSaved] = useState<{ key: string; detail: PythonDeploymentRelease | null } | null>(null)
  const id = project?.id
  const candidate = project?.candidateRelease
  const savedKey = JSON.stringify([id, candidate, token, refreshVersion, savedAttempt])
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
    action={<Button variant="outline" disabled={!enabled} onClick={() => { setSelection(null); setResult(null); setChoosing(true) }}>Change source</Button>}>
    {!enabled ? <p className="text-sm text-muted-foreground">Source unavailable while access or state is being verified.</p> :
      saved?.key !== savedKey ? <HostingLoading label="Loading staged source…" panel /> :
      !savedDetail ? <div className="space-y-2">
        <p role="alert" className="text-sm text-destructive">Staged source could not be verified.</p>
        <Button variant="outline" onClick={() => setSavedAttempt(attempt => attempt + 1)}>Retry staged-source read</Button>
      </div> :
      <dl className="grid gap-3 text-sm sm:grid-cols-2" aria-label="Staged source">
        <div><dt className="text-muted-foreground">Repository</dt><dd className="break-all">{savedDetail.repository}</dd></div>
        <div><dt className="text-muted-foreground">Commit</dt><dd className="break-all">{savedDetail.commit}</dd></div>
        <div><dt className="text-muted-foreground">Directory</dt><dd>{savedDetail.directory || "/"}</dd></div>
        <div><dt className="text-muted-foreground">Entrypoint</dt><dd>{savedDetail.source.entrypoint}</dd></div>
        <div><dt className="text-muted-foreground">Requirements</dt><dd>{savedDetail.source.requirementsFile ?? "None"}</dd></div>
        <div><dt className="text-muted-foreground">Frontend</dt><dd>{savedDetail.source.frontendDirectory ?? "None"}</dd></div>
      </dl>}
    {enabled && savedDetail && <>
      {project?.state === "not-provisioned" && <Button variant="outline" onClick={() => {
        const { repository, directory, commit } = savedDetail
        setSelection({ repository, directory, commit }); setResult(null); setChoosing(true)
      }}>Edit configuration</Button>}
      <PythonGitHubUpdate key={savedKey} source={savedDetail} onReview={value => {
        setSelection(value); setResult(null); setChoosing(true)
      }} />
    </>}
  </WorkspaceCard>
  return <WorkspaceCard title="Source files" description={selection ? "Review the pinned source and application settings." : "Choose a repository, branch and directory."}
    action={candidate && <Button variant="outline" disabled={!enabled || staging} onClick={() => {
      setSelection(null); setResult(null); setSaved(null); setChoosing(false)
    }}>Cancel source change</Button>}>
      {!selection && enabled && <GitHubAccountPanel refreshToken={0} onboarding autoLoadRepositories singleBranchShortcut
        onManageConnection={() => navigate("/github")}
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
      {preview && <section aria-label="Python source review" className="grid min-w-0 gap-4 border-t pt-4">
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
          previous={savedDetail && savedDetail.commit === preview.commit && savedDetail.repository === preview.repository &&
            savedDetail.directory === preview.directory ? savedDetail : undefined}
          enabled={enabled && !pending} onStaged={onStaged} onUncertain={onUncertain} onBusy={value => { setStaging(value); onBusy?.(value) }} />}
      </section>}
  </WorkspaceCard>
}
