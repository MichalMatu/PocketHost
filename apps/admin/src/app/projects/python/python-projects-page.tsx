import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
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
import { NodeOwnerPanel } from "../node-owner-panel"
import { PythonWorkspace, pythonWorkspaceTab, pythonProjectPath, pythonStatus } from "./python-workspace"
import { readPythonSourceSelection } from "./python-project-client"
import {
  createPythonProject, readPythonCatalog, readPythonOwner, PythonRequestError, type PythonCatalog,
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
  const selection = readPythonSourceSelection(location.state)
  const [catalog, updateCatalog] = useState<PythonCatalog | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [token, setToken] = useState("")
  const [authorized, setAuthorized] = useState(false)
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const operation = useRef(false)
  const reads = useRef(0)
  const tokenRef = useRef("")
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
      const current = await readPythonCatalog(tokenRef.current)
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
  const access = catalog?.accessMode === "trusted-lan" || authorized
  const current = catalog?.projects.find(project => project.id === selected)
  const create = () => void run(async () => {
    if (!catalog || loading || !access || uncertain) return
    try {
      const result = await createPythonProject(name.trim(), tokenRef.current)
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
  const feedback = error && <p role="alert" className="text-sm text-destructive">{error}</p>
  return <StandardPageLayout title={adding ? "Add Python application" : selected ? "Application details" : "Python applications"}
    onRefresh={() => { if (!operation.current && !busy) void refresh() }} refreshDisabled={busy || loading} refreshPending={loading}>
    {catalog?.accessMode === "protected" && <NodeOwnerPanel trusted={false} authorized={authorized}
      configured={configured} token={token} busy={busy} lanView={false}
      onToken={value => { tokenRef.current = value; setToken(value); setAuthorized(false) }}
      onUnlock={() => void run(async () => {
        const attempted = tokenRef.current
        const session = await readPythonOwner(attempted)
        if (attempted !== tokenRef.current) return
        setConfigured(session.configured)
        setAuthorized(session.mode === "protected" && session.authorized)
      })}
      onLock={() => { tokenRef.current = ""; setToken(""); setAuthorized(false) }} />}
    {adding ? <WorkspaceCard title="Create Python project"
      action={<ProjectBack label="Applications" disabled={busy} onBack={() => navigate("/projects?runtime=python")} />}>
      {feedback}
      {selection && <p className="text-sm break-all">Selected source: {selection.repository} · {selection.directory || "/"} · {selection.commit.slice(0, 12)}</p>}
      <div className="flex flex-col gap-4">
        <label className="grid min-w-0 flex-1 gap-1 text-sm">Project name
          <Input value={name} maxLength={60} onChange={event => setName(event.target.value)} />
        </label>
        <Button className={"self-end w-full sm:w-auto " + pageActionClass} disabled={!catalog || loading || busy || !access || uncertain || name.trim().length < 2}
          onClick={create}>Create project</Button>
      </div>
      {busy && <p role="status" className="sr-only">Creating project and verifying readback…</p>}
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
              statusVariant={project.state === "unknown" ? "destructive" : project.state === "running" ? "secondary" : "outline"}
              selected={false} disabled={busy || loading}
              onSelect={() => navigate(pythonProjectPath(project.id, pythonWorkspaceTab(null, project)))} />
          </li>)}
        </InventoryList>}
      </CardContent>
    </Card>}
  </StandardPageLayout>
}
