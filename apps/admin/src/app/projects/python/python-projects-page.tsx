import { usePanelAuth } from "../../security/panel-auth-client"
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useLocation, useNavigate, useSearchParams } from "react-router-dom"
import { Plus } from "lucide-react"
import { StandardPageLayout, pageActionClass } from "@/components/layouts/standard-page-layout"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ProjectBack, WorkspaceCard } from "@/components/project-workspace"
import { HostingProjectRow } from "@/components/hosting-project-row"
import { InventoryList } from "@/components/inventory-card"
import { Input } from "@/components/ui/input"
import { HostingLoading } from "@/components/hosting-loading"
import { getHostingOwnerToken, useHostingOwnerToken } from "../../security/hosting-session"
import { HostingAccessNotice } from "../../security/hosting-access-notice"
import { PythonWorkspace, pythonWorkspaceTab, pythonProjectPath, pythonStatus } from "./python-workspace"
import { pythonRepositoryLaunch } from "./python-repository-run"
import { deployInitialPythonApplication, type PythonDeploymentPhase } from "./python-initial-deployment"
import { PythonDeploymentProgress } from "./python-deployment-progress"
import {
  createPythonProject, readPythonCatalog, readPythonSourceSelection, previewPythonSource, stagePythonSource,
  readPythonRelease, PythonRequestError, type PythonCatalog, type PythonSourcePreview,
} from "./python-project-client"

export function PythonProjectsPage({ adding }: { adding: boolean }) {
  const navigate = useNavigate()
  const location = useLocation()
  const activeLocation = useRef<string | null>(null)
  useLayoutEffect(() => {
    activeLocation.current = location.key
    return () => { activeLocation.current = null }
  }, [location.key])
  const [params] = useSearchParams()
  const selected = params.get("project")
  const [refreshVersion, setRefreshVersion] = useState(0)
  const selection = useMemo(() => readPythonSourceSelection(location.state), [location.state])
  const [catalog, updateCatalog] = useState<PythonCatalog | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const token = useHostingOwnerToken()
  const panelSession = usePanelAuth()?.status.authenticated === true
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const operation = useRef(false)
  const reads = useRef(0)
  const setCatalog = useCallback((next: PythonCatalog) => {
    reads.current++
    updateCatalog(next)
    setLoading(false)
  }, [])
  const refresh = useCallback(async () => {
    const sequence = ++reads.current
    setLoading(true)
    setError("")
    try {
      const current = await readPythonCatalog(getHostingOwnerToken())
      if (sequence !== reads.current) return
      updateCatalog(current)
      setRefreshVersion(value => value + 1)
    } catch (reason) {
      if (sequence !== reads.current) return
      updateCatalog(null)
      setError(reason instanceof PythonRequestError ? reason.message : "Could not load Python applications.")
    } finally {
      if (sequence === reads.current) setLoading(false)
    }
  }, [])
  const invalidateReads = useCallback(() => { reads.current++ }, [])
  useEffect(() => {
    let current = true
    void Promise.resolve().then(() => { if (current) return refresh() })
    return () => { current = false; invalidateReads() }
  }, [refresh, invalidateReads])
  const run = async (action: () => Promise<void>) => {
    if (operation.current) return
    operation.current = true
    setBusy(true)
    setError("")
    try {
      await action()
    } catch (reason) {
      setError(reason instanceof PythonRequestError ? reason.message : "Operation could not be confirmed. Refresh the catalog.")
    } finally {
      operation.current = false
      setBusy(false)
    }
  }
  const access = catalog?.accessMode === "trusted-lan" || panelSession || Boolean(token)
  const current = catalog?.projects.find(project => project.id === selected)
  const [checked, setChecked] = useState<{ key: string; preview: PythonSourcePreview | null } | null>(null)
  const [quickRunning, setQuickRunning] = useState(false)
  const [quickPhase, setQuickPhase] = useState<PythonDeploymentPhase | null>(null)
  const [quickFailed, setQuickFailed] = useState(false)
  const launchKey = JSON.stringify([selection, token, refreshVersion])
  const checking = Boolean(adding && selection && access && !loading && checked?.key !== launchKey)
  const preview = checked?.key === launchKey ? checked.preview : null
  const launch = useMemo(() => {
    try { return preview && pythonRepositoryLaunch(preview) }
    catch { return null }
  }, [preview])
  useEffect(() => {
    if (!adding || !selection || !access || loading) return
    let active = true
    void previewPythonSource(selection, token).then(value => {
      if (active) setChecked({ key: launchKey, preview: value })
    }, () => {
      if (active) setChecked({ key: launchKey, preview: null })
    })
    return () => { active = false }
  }, [adding, selection, access, loading, token, launchKey])
  const shortcutName = selection?.repository.split("/").at(-1)?.slice(0, 60) ?? ""
  const runRepository = () => void run(async () => {
    if (!selection || !preview || !launch || !access || loading || uncertain || shortcutName.length < 2) return
    const owner = getHostingOwnerToken()
    if (owner !== token) return
    setQuickRunning(true)
    setQuickFailed(false)
    setQuickPhase(null)
    let draft: Awaited<ReturnType<typeof createPythonProject>> | undefined
    try {
      draft = await createPythonProject(shortcutName, owner)
      setCatalog(draft.catalog)
      const staged = await stagePythonSource(draft.project, preview, launch, owner)
      setCatalog(staged)
      const project = staged.projects.find(row => row.id === draft?.project.id)
      if (!project?.candidateRelease) throw Error("Staged source not verified.")
      const release = await readPythonRelease(project.id, project.candidateRelease, owner)
      await deployInitialPythonApplication(project, release, owner, [], setQuickPhase, setCatalog)
      if (activeLocation.current === location.key)
        void navigate(pythonProjectPath(project.id, "overview"), { replace: true })
    } catch (reason) {
      setQuickFailed(true)
      setUncertain(true)
      if (draft && activeLocation.current === location.key) {
        try { setCatalog(await readPythonCatalog(owner)) } catch { /* Leave the last confirmed draft visible. */ }
        if (activeLocation.current === location.key)
          void navigate(pythonProjectPath(draft.project.id, "deployment"), { replace: true, state: selection })
      }
      throw reason
    } finally { setQuickRunning(false) }
  })
  const create = () => void run(async () => {
    if (!catalog || loading || !access || uncertain) return
    try {
      const result = await createPythonProject(name.trim(), getHostingOwnerToken())
      setCatalog(result.catalog)
      setName("")
      if (activeLocation.current === location.key)
        void navigate(pythonProjectPath(result.project.id, "source"),
          { replace: true, state: selection })
    } catch (reason) {
      if (!(reason instanceof PythonRequestError && reason.status === 400)) setUncertain(true)
      throw reason
    }
  })
  const accessNotice = catalog?.accessMode === "protected" && !access && <HostingAccessNotice />
  const feedback = <>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}{accessNotice}</>
  return <StandardPageLayout title={adding ? "Add Python application" : selected ? "Application details" : "Python applications"}
    onRefresh={() => { if (!operation.current && !busy) void refresh() }} refreshDisabled={busy || loading} refreshPending={loading}>
    {selected && current && accessNotice}
    {adding ? <WorkspaceCard title={launch ? "Run Python application" : "Create Python project"}
      action={<ProjectBack label="Applications" disabled={busy} onBack={() => navigate("/projects?runtime=python")} />}>
      {feedback}
      {selection && <p className="text-sm break-all">Selected source: {selection.repository} · {selection.directory || "/"} · {selection.commit.slice(0, 12)}</p>}
      {checking && <HostingLoading label="Checking launch settings…" />}
      {selection && !checking && checked?.key === launchKey && !launch &&
        <p className="text-sm text-muted-foreground">PocketHost could not determine all launch settings for this repository.</p>}
      {launch && shortcutName.length >= 2 ? <>
        {quickPhase ? <PythonDeploymentProgress phase={quickPhase} failed={quickFailed} /> :
          quickRunning && <p role="status" className="text-sm text-muted-foreground">Creating project and staging source…</p>}
        <Button className={pageActionClass} disabled={busy || loading || !access || uncertain}
          onClick={runRepository}>Run application</Button>
      </> : !checking && <div className="flex flex-col gap-4">
        <label className="grid min-w-0 flex-1 gap-1 text-sm">Project name
          <Input value={name} maxLength={60} onChange={event => setName(event.target.value)} />
        </label>
        <Button className={"self-end w-full sm:w-auto " + pageActionClass} disabled={!catalog || loading || busy || !access || uncertain || name.trim().length < 2}
          onClick={create}>{busy ? "Creating project…" : "Create project"}</Button>
      </div>}
      {busy && !quickRunning && <p role="status" className="text-sm text-muted-foreground">Waiting for the host to confirm the new project.</p>}
      {uncertain && <p role="alert" className="text-sm text-destructive">Creation may have completed. Inspect Applications before attempting another creation.</p>}
    </WorkspaceCard> : selected ? current
      ? <PythonWorkspace key={current.id} project={current} token={token}
          selection={current.candidateRelease ? null : selection} tab={pythonWorkspaceTab(params.get("tab"), current)}
          enabled={Boolean(!loading && access)} busy={busy} refreshVersion={refreshVersion} error={error}
          onTab={tab => {
            if (activeLocation.current === location.key)
              void navigate(pythonProjectPath(current.id, tab), { replace: true, state: selection })
          }}
          onArchived={next => {
            setCatalog(next)
            if (activeLocation.current === location.key)
              void navigate("/projects?runtime=python", { replace: true })
          }}
          onBusy={setBusy} onChanged={setCatalog} />
      : <WorkspaceCard title="Application details" action={<ProjectBack label="Applications" onBack={() => navigate("/projects?runtime=python")} />}>
        {feedback}
        {loading && <HostingLoading label="Loading application…" panel />}
        {!loading && catalog && <p role="alert">Application not found.</p>}
      </WorkspaceCard>
    : <Card role="region" aria-labelledby="python-catalog-heading">
      <CardHeader>
        <CardTitle><h2 id="python-catalog-heading">Python applications</h2></CardTitle>
        <CardAction><Button className={pageActionClass} disabled={busy || loading || !catalog || catalog.projects.length >= 8}
          onClick={() => navigate("/projects/new?runtime=python")}>
          <Plus aria-hidden="true" data-icon="inline-start" />Add application
        </Button></CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {feedback}
        {loading && !catalog && <HostingLoading label="Loading Python applications…" />}
        {loading && catalog && <span role="status" className="sr-only">Refreshing Python applications…</span>}
        {catalog?.projects.length === 0 && <p className="text-sm text-muted-foreground">No Python applications.</p>}
        {catalog && catalog.projects.length > 0 && <InventoryList>
          {catalog.projects.map(project => <li key={project.id}>
            <HostingProjectRow name={project.name} status={pythonStatus(project)}
              metadata={project.port == null ? undefined : <span>Port {project.port}</span>}
              statusVariant={project.state === "unknown" ? "destructive" : project.state === "running" ? "secondary" : "outline"}
              selected={false} disabled={busy || loading}
              onSelect={() => navigate(pythonProjectPath(project.id, pythonWorkspaceTab(null, project)))} />
          </li>)}
        </InventoryList>}
      </CardContent>
    </Card>}
  </StandardPageLayout>
}
