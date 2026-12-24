import { useEffect, useId, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { deleteRelease, verifyPrunedInventory } from "../../hosting/release-prune"
import { PythonReleaseHistory } from "./python-release-history"
import { HostingLoading } from "@/components/hosting-loading"
import { deployInitialPythonApplication, type PythonDeploymentPhase } from "./python-initial-deployment"
import { PythonDeploymentProgress } from "./python-deployment-progress"
import { readPythonRelease, readPythonReleaseInventory, applyPythonDeployment, type PythonProject, type PythonCatalog,
  type PythonDeploymentRelease, type PythonDeploymentAction } from "./python-project-client"
import { suggestPythonDataDirectories } from "./python-data-directories"

export function PythonDeploymentPanel({ project, token, enabled, refreshVersion, onBusy, onChanged, onSource, onStarted, onUncertain }: {
  project: PythonProject; token: string; enabled: boolean; refreshVersion: number
  onBusy: (busy: boolean) => void; onChanged: (catalog: PythonCatalog) => void
  onSource: () => void; onStarted: () => void; onUncertain: () => void
}) {
  const [detail, setDetail] = useState<PythonDeploymentRelease | null>(null)
  const [settledKey, setSettledKey] = useState("")
  const [busy, setBusy] = useState(false)
  const [phase, setPhase] = useState("")
  const [initialPhase, setInitialPhase] = useState<PythonDeploymentPhase | null>(null)
  const [uncertain, setUncertain] = useState(false)
  const [error, setError] = useState("")
  const [directoryDraft, setDirectoryDraft] = useState<{ release: string; value: string } | null>(null)
  const [compatible, setCompatible] = useState(false)
  const [initialize, setInitialize] = useState(false)
  const [revision, setRevision] = useState(0)
  const flight = useRef(false)
  const candidate = project.candidateRelease
  const suggestions = detail?.id === candidate ? suggestPythonDataDirectories(detail.data) : []
  const directories = directoryDraft?.release === candidate ? directoryDraft.value : suggestions.join("\n")
  const dataHelpId = useId()
  const directoryPaths = directories.split("\n").map(line => line.trim()).filter(Boolean)
  const invalidDirectories = directoryPaths.length > 32 || new Set(directoryPaths).size !== directoryPaths.length ||
    directoryPaths.some(name => name.length > 512 || name.split("/").some(part => !/^[A-Za-z0-9._-]+$/.test(part) || part === "." || part === ".."))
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
  const apply = async (action: Extract<PythonDeploymentAction, "prepare" | "provision" | "select" | "select-stored" | "rollback"> | "initial-deploy", storedRelease?: string) => {
    if (disabled || flight.current) return
    if ((action === "provision" || action === "initial-deploy") && invalidDirectories) return
    flight.current = true
    setBusy(true)
    onBusy(true)
    setError("")
    setInitialPhase(null)
    try {
      if (action === "initial-deploy") {
        if (!detail) throw new Error("No reviewed release.")
        await deployInitialPythonApplication(project, detail, token, directoryPaths, setInitialPhase, onChanged)
        onStarted()
      } else {
        setPhase(action === "prepare" ? "Preparing dependencies and build" : "Host operation in progress")
        onChanged(await applyPythonDeployment(project, action, token, directoryPaths, initialize, storedRelease))
      }
      setCompatible(false)
      setInitialize(false)
      if (action === "prepare") setRevision(value => value + 1)
    } catch {
      setUncertain(true)
      onUncertain()
    } finally {
      flight.current = false
      setPhase("")
      setBusy(false)
      onBusy(false)
    }
  }
  const prune = async (release: string, expectedRevision: string, before: string[]) => {
    if (disabled || flight.current || !["stopped", "not-provisioned"].includes(project.state) ||
        [candidate, project.activeRelease, project.lastGoodRelease, project.previousGoodRelease].includes(release)) return
    flight.current = true
    setBusy(true)
    onBusy(true)
    setPhase("Deleting archived release")
    setError("")
    try {
      await deleteRelease(project.id, release, token, expectedRevision)
      verifyPrunedInventory(before, await readPythonReleaseInventory(project, token), release)
      setRevision(value => value + 1)
    } catch {
      setUncertain(true)
      onUncertain()
    } finally {
      flight.current = false
      setBusy(false)
      onBusy(false)
      setPhase("")
    }
  }
  if (!candidate && project.state === "not-provisioned") return <Card>
    <CardHeader><CardTitle><h2>Deploy application</h2></CardTitle></CardHeader>
    <CardContent className="space-y-3">
      <p className="text-sm text-muted-foreground">Select and configure source before deployment.</p>
      <Button disabled={!enabled || busy} onClick={onSource}>Add source</Button>
    </CardContent>
  </Card>
  return <>
  <Card>
    <CardHeader><CardTitle><h2>{project.state === "not-provisioned" ? "Deploy application" : "Deployment"}</h2></CardTitle></CardHeader>
    <CardContent className="space-y-3">
      {initialPhase && <PythonDeploymentProgress phase={initialPhase} failed={!busy && uncertain} />}
      {busy && !initialPhase && phase && <HostingLoading label={phase + "…"} />}
      {project.state !== "not-provisioned" && <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div><dt className="text-muted-foreground">Active release</dt><dd className="break-all">{project.activeRelease ?? "None"}</dd></div>
        {candidate && candidate !== project.activeRelease &&
          <div><dt className="text-muted-foreground">Candidate</dt><dd className="break-all">{candidate}</dd></div>}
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
            <Textarea value={directories} disabled={disabled} aria-describedby={dataHelpId}
              aria-invalid={invalidDirectories || undefined} placeholder="Example: data"
              onChange={event => {
              if (candidate) setDirectoryDraft({ release: candidate, value: event.target.value })
            }} />
          </label>
          <p id={dataHelpId} className={invalidDirectories ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
            role={invalidDirectories ? "alert" : undefined}>
            {invalidDirectories ? "Use a different relative folder on each line, for example data or uploads/photos. Don’t paste commands here." :
              suggestions.length > 0 ? "Suggested from the reviewed configuration. These paths are folders, not commands. SQLite folders are prepared automatically." :
                "Leave blank unless the app needs a data folder. Enter relative folders such as data, not commands or database files."}
          </p>
          <p className="text-sm text-muted-foreground">Deploy &amp; start prepares the reviewed dependencies and build if needed, reserves the application port, {detail.initializationReviewed ? "runs the reviewed initialization, " : ""}and starts this release.</p>
          <Button disabled={disabled || invalidDirectories} onClick={() => void apply("initial-deploy")}>Deploy &amp; start</Button>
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
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </CardContent>
  </Card>
  <PythonReleaseHistory key={project.id + ":" + candidate + ":" + project.activeRelease + ":" + refreshVersion + ":" + revision}
    project={project} token={token} enabled={enabled && !busy && !uncertain}
    selectionEnabled={!disabled} onSelect={release => void apply("select-stored", release)}
    onPrune={(release, expectedRevision, before) => void prune(release, expectedRevision, before)} />
  </>
}
