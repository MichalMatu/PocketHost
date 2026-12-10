import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { PythonReleaseHistory } from "./python-release-history"
import { HostingLoading } from "@/components/hosting-loading"
import { deployInitialPythonApplication } from "./python-initial-deployment"
import { PythonUnitLogs } from "./python-unit-logs"
import { readPythonRelease, applyPythonDeployment, type PythonProject, type PythonCatalog,
  type PythonDeploymentRelease, type PythonDeploymentAction } from "./python-project-client"

export function PythonDeploymentPanel({ project, token, enabled, refreshVersion, onBusy, onChanged, onSource, onStarted }: {
  project: PythonProject; token: string; enabled: boolean; refreshVersion: number
  onBusy: (busy: boolean) => void; onChanged: (catalog: PythonCatalog) => void
  onSource: () => void; onStarted: () => void
}) {
  const [detail, setDetail] = useState<PythonDeploymentRelease | null>(null)
  const [settledKey, setSettledKey] = useState("")
  const [busy, setBusy] = useState(false)
  const [phase, setPhase] = useState("")
  const [uncertain, setUncertain] = useState(false)
  const [error, setError] = useState("")
  const [directories, setDirectories] = useState("")
  const [compatible, setCompatible] = useState(false)
  const [initialize, setInitialize] = useState(false)
  const [revision, setRevision] = useState(0)
  const flight = useRef(false)
  const candidate = project.candidateRelease
  const readKey = JSON.stringify([project.id, candidate, token, refreshVersion, revision])
  const loading = settledKey !== readKey
  useEffect(() => {
    let current = true
    void Promise.resolve().then(async () => {
      if (!current) return
      setDetail(null)
      setUncertain(false)
      setError("")
      setCompatible(false)
      setInitialize(false)
      if (!candidate) return
      const value = await readPythonRelease(project.id, candidate, token)
      if (current) setDetail(value)
    }).catch(() => {
      if (current) {
        setUncertain(true)
        setError("Release details unavailable. Refresh before deployment.")
      }
    }).finally(() => { if (current) setSettledKey(readKey) })
    return () => { current = false }
  }, [project.id, candidate, token, readKey])
  const disabled = !enabled || busy || loading || uncertain || project.state === "unknown"
  const prepared = detail?.id === candidate && detail.preparation === "prepared"
  const prior = project.lastGoodRelease !== project.activeRelease ? project.lastGoodRelease : project.previousGoodRelease
  const apply = async (action: PythonDeploymentAction | "initial-deploy") => {
    if (disabled || flight.current) return
    const paths = directories.split("\n").map(line => line.trim()).filter(Boolean)
    if ((action === "provision" || action === "initial-deploy") && (paths.length > 32 || new Set(paths).size !== paths.length ||
      paths.some(name => name.length > 512 || name.split("/").some(part => !/^[A-Za-z0-9._-]+$/.test(part) || part === "." || part === "..")))) {
      setError("Review distinct relative data directories.")
      return
    }
    flight.current = true
    setBusy(true)
    onBusy(true)
    setError("")
    try {
      if (action === "initial-deploy") {
        if (!detail) throw new Error("No reviewed release.")
        await deployInitialPythonApplication(project, detail, token, paths, setPhase, onChanged)
        onStarted()
      } else {
        setPhase(action === "prepare" ? "Preparing dependencies and build" : "Host operation in progress")
        onChanged(await applyPythonDeployment(project, action, token, paths, initialize))
        if (action === "start") onStarted()
      }
      setCompatible(false)
      setInitialize(false)
      if (action === "prepare") setRevision(value => value + 1)
    } catch {
      setUncertain(true)
      setError("Operation could not be confirmed. Refresh and inspect the host before retrying.")
    } finally {
      flight.current = false
      setPhase("")
      setBusy(false)
      onBusy(false)
    }
  }
  if (!candidate && project.state === "not-provisioned") return <Card>
    <CardHeader><CardTitle><h2>Deploy application</h2></CardTitle></CardHeader>
    <CardContent className="space-y-3">
      <p className="text-sm text-muted-foreground">Select and configure source before deployment.</p>
      <Button disabled={!enabled || busy} onClick={onSource}>Add source</Button>
    </CardContent>
  </Card>
  return <Card>
    <CardHeader><CardTitle><h2>{project.state === "not-provisioned" ? "Deploy application" : "Deployment"}</h2></CardTitle></CardHeader>
    <CardContent className="space-y-3">
      {project.state !== "not-provisioned" && <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div><dt className="text-muted-foreground">Runtime</dt><dd>{project.state}</dd></div>
        <div><dt className="text-muted-foreground">Reserved port</dt><dd>{project.port ?? "Not reserved"}</dd></div>
        <div><dt className="text-muted-foreground">Active release</dt><dd className="break-all">{project.activeRelease ?? "None"}</dd></div>
        <div><dt className="text-muted-foreground">Candidate</dt><dd className="break-all">{candidate ?? "None"}</dd></div>
      </dl>}
      {loading && <HostingLoading label="Reading release…" panel />}
      {detail && <div className="space-y-2 border-t pt-3">
        <p className="text-sm break-all">{detail.repository} · {detail.commit}</p>
        <p className="text-sm">Preparation: {detail.preparation === "prepared" ? "Ready" : detail.preparation === "not-prepared" ? "Required" : "Unverified"}</p>
        <p className="text-sm">{detail.profile} · {detail.source.entrypoint}</p>
        {detail.guestPackages.length > 0 && <p className="text-sm">Guest packages: {detail.guestPackages.join(", ")}</p>}
        {detail.preparation === "not-prepared" && project.state !== "not-provisioned" && <Button disabled={disabled}
          onClick={() => void apply("prepare")}>Prepare dependencies and build</Button>}
        {project.state === "not-provisioned" && (prepared || detail.preparation === "not-prepared") && <>
          <label className="grid gap-1 text-sm">Data directories (optional, one per line)
            <Textarea value={directories} disabled={disabled} onChange={event => setDirectories(event.target.value)} />
          </label>
          <p className="text-sm text-muted-foreground">Deploy &amp; start prepares the reviewed dependencies and build if needed, reserves the application port, {detail.initializationReviewed ? "runs the reviewed initialization, " : ""}and starts this release.</p>
          <Button disabled={disabled} onClick={() => void apply("initial-deploy")}>Deploy &amp; start</Button>
        </>}
      </div>}
      {project.state === "stopped" && ((prepared && candidate !== project.activeRelease) || (prior && prior !== project.activeRelease)) &&
        <div className="space-y-2 border-t pt-3">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={compatible} disabled={disabled}
            onChange={event => setCompatible(event.target.checked)} />Reviewed data compatibility with selected release</label>
          <p className="text-sm text-muted-foreground">Release changes do not restore application data.</p>
          {prepared && candidate !== project.activeRelease && detail?.initializationReviewed &&
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={initialize} disabled={disabled}
              onChange={event => setInitialize(event.target.checked)} />Run reviewed initialization</label>}
          <div className="flex flex-wrap gap-2">
            {prepared && candidate !== project.activeRelease && <Button disabled={disabled || !compatible} onClick={() => void apply("select")}>Select candidate</Button>}
            {prior && prior !== project.activeRelease && <Button variant="outline" disabled={disabled || !compatible} onClick={() => void apply("rollback")}>Rollback release</Button>}
          </div>
        </div>}
      {project.activeRelease && <div className="flex flex-wrap gap-2">
        {project.state === "stopped" && <Button disabled={disabled} onClick={() => void apply("start")}>Start</Button>}
        {project.state === "running" && <>
          <Button disabled={disabled} onClick={() => void apply("restart")}>Restart</Button>
          <Button variant="outline" disabled={disabled} onClick={() => void apply("stop")}>Stop</Button>
        </>}
      </div>}
      {project.activeRelease && <PythonUnitLogs
        key={JSON.stringify([project.id, project.activeRelease, refreshVersion, token, busy, enabled])}
        project={project} token={token} enabled={!disabled} />}
      <PythonReleaseHistory key={project.id + ":" + candidate + ":" + project.activeRelease + ":" + refreshVersion}
        project={project} token={token} enabled={enabled && !busy} />
      {busy && <p role="status" className="text-sm text-muted-foreground">{phase}…</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </CardContent>
  </Card>
}
