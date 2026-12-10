import { useCallback, useEffect, useRef, useState } from "react"
import { useLocation, useNavigate, useSearchParams } from "react-router-dom"
import { StandardPageLayout, pageActionClass } from "@/components/layouts/standard-page-layout"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { HostingLoading } from "@/components/hosting-loading"
import { NodeOwnerPanel } from "../node-owner-panel"
import { PythonSourceReview } from "./python-source-review"
import { PythonDeploymentPanel } from "./python-deployment-panel"
import { PythonBackupPanel } from "./python-backup-panel"
import { readPythonSourceSelection } from "./python-project-client"
import {
  createPythonProject, readPythonCatalog, readPythonOwner, PythonRequestError, type PythonCatalog,
} from "./python-project-client"

export function PythonProjectsPage({ adding }: { adding: boolean }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const selected = params.get("project")
  const deployment = params.get("tab") === "deployment"
  const backups = params.get("tab") === "backups"
  const [refreshVersion, setRefreshVersion] = useState(0)
  const selection = readPythonSourceSelection(location.state)
  const [catalog, setCatalog] = useState<PythonCatalog | null>(null)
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
  const refresh = useCallback(async () => {
    const sequence = ++reads.current
    setLoading(true)
    setError("")
    try {
      const current = await readPythonCatalog(tokenRef.current)
      if (sequence !== reads.current) return
      setCatalog(current)
      setRefreshVersion(value => value + 1)
    } catch (reason) {
      if (sequence !== reads.current) return
      setCatalog(null)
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
      void navigate(selection ? "/projects?runtime=python&project=" + result.project.id : "/projects?runtime=python",
        { replace: true, state: selection })
    } catch (reason) {
      if (!(reason instanceof PythonRequestError && reason.status === 400)) setUncertain(true)
      throw reason
    }
  })
  return <StandardPageLayout title={adding ? "Add Python application" : "Python applications"}
    onRefresh={() => { if (!operation.current && !busy) void refresh() }} refreshDisabled={busy} refreshPending={loading}>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {loading && <HostingLoading label="Loading Python applications…" />}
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
    {adding && selection && <PythonSourceReview key={selection.commit + ":" + selection.directory}
      initial={selection} token={token} enabled={Boolean(catalog && !loading && access && !busy)} />}
    {!adding && current && (deployment
      ? <PythonDeploymentPanel key={current.id} project={current} token={token}
          enabled={Boolean(!loading && access)} refreshVersion={refreshVersion} onBusy={setBusy} onChanged={setCatalog} />
      : backups ? <PythonBackupPanel key={current.id} project={current} token={token}
          enabled={Boolean(!loading && access)} refreshVersion={refreshVersion} onBusy={setBusy} />
      : <PythonSourceReview key={current.id + ":" + current.candidateRelease} initial={selection} token={token}
          project={current} onStaged={setCatalog} onBusy={setBusy}
          enabled={Boolean(!loading && access && !busy)} />)}
    {adding ? <Card>
      <CardHeader><CardTitle><h2>Create Python project</h2></CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <label className="grid gap-1 text-sm">Project name
          <Input value={name} maxLength={60} onChange={event => setName(event.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button className={pageActionClass} disabled={!catalog || loading || busy || !access || uncertain || name.trim().length < 2}
            onClick={create}>Create project</Button>
          <Button variant="outline" className={pageActionClass} disabled={busy}
            onClick={() => navigate("/projects?runtime=python")}>Applications</Button>
        </div>
        {uncertain && <p role="alert" className="text-sm text-destructive">Creation may have completed. Inspect Applications before attempting another creation.</p>}
      </CardContent>
    </Card> : <Card>
      <CardHeader><CardTitle><h2>Python applications</h2></CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <Button className={pageActionClass} disabled={busy} onClick={() => navigate("/projects/new?runtime=python")}>Add Python application</Button>
        {catalog?.projects.length === 0 && <p className="text-sm text-muted-foreground">No Python applications.</p>}
        {catalog?.projects.map(project => <div key={project.id} className="rounded-md border p-3">
          <p className="font-medium">{project.name}</p>
          <p className="text-sm text-muted-foreground">{project.state}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy || loading}
              onClick={() => navigate("/projects?runtime=python&project=" + project.id)}>Source</Button>
            <Button variant="outline" disabled={busy || loading}
              onClick={() => navigate("/projects?runtime=python&project=" + project.id + "&tab=deployment")}>Deployment</Button>
            <Button variant="outline" disabled={busy || loading}
              onClick={() => navigate("/projects?runtime=python&project=" + project.id + "&tab=backups")}>Backups</Button>
          </div>
        </div>)}
      </CardContent>
    </Card>}
  </StandardPageLayout>
}
