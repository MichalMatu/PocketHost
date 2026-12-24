import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { reviewPythonRuntimeSelection, reviewPythonHttpSelection } from "../../../../../../src/shared/python-runtime-selection"
import { reviewPythonDataSelection } from "../../../../../../src/shared/python-data-selection"
import { deployInitialPythonApplication, type PythonDeploymentPhase } from "./python-initial-deployment"
import { PythonDeploymentProgress } from "./python-deployment-progress"
import { suggestPythonDataDirectories } from "./python-data-directories"
import { readPythonRelease, stagePythonSource, type PythonStageConfig, type PythonSourcePreview, type PythonProject, type PythonCatalog, type PythonDeploymentRelease } from "./python-project-client"

const lines = (text: string) => text.split("\n").map(line => line.trim()).filter(Boolean)
function pairs(text: string): Record<string, string> {
  const result: Record<string, string> = Object.create(null)
  for (const line of lines(text)) {
    const index = line.indexOf("=")
    if (index < 1 || Object.hasOwn(result, line.slice(0, index).trim()))
      throw new Error("Use distinct name=value entries.")
    result[line.slice(0, index).trim()] = line.slice(index + 1)
  }
  return result
}
function bindings(text: string) {
  return lines(text).map(line => {
    const [environment, path, format, ...rest] = line.split(/\s+/)
    if (!environment || !path || (format !== "path" && format !== "sqlite-url") || rest.length)
      throw new Error("Use NAME relative/path path or NAME relative/path sqlite-url.")
    return { environment, path, format } as { environment: string; path: string; format: "path" | "sqlite-url" }
  })
}

export function PythonStageForm({ project, preview, previous, token, enabled, onStaged, onBusy, onUncertain }: {
  project: PythonProject; preview: PythonSourcePreview; previous?: PythonDeploymentRelease; token: string; enabled: boolean
  onStaged: (catalog: PythonCatalog, started?: boolean) => void; onBusy: (busy: boolean) => void; onUncertain?: () => void
}) {
  const [entrypoint, setEntrypoint] = useState(previous?.source.entrypoint ?? preview.plan?.entrypoint ?? "")
  const [requirements, setRequirements] = useState(previous ? previous.source.requirementsFile ?? "" : preview.plan?.requirementsFile ?? "")
  const [frontend, setFrontend] = useState(previous ? previous.source.frontendDirectory ?? "" : preview.plan?.frontend?.directory ?? "")
  const [build, setBuild] = useState(preview.frontendBuild ?? "")
  const [commands, setCommands] = useState(Object.entries(preview.frontendCommands ?? {}).map(([command, pkg]) => command + "=" + pkg).join("\n"))
  const [packages, setPackages] = useState((previous?.guestPackages ?? preview.guestPackageSuggestions).join("\n"))
  const [packageHints, setPackageHints] = useState(preview.guestPackageSuggestions.length > 0)
  const [args, setArgs] = useState("")
  const [initialization, setInitialization] = useState("")
  const [host, setHost] = useState(preview.httpSuggestions?.hostEnvironment ?? "HOST")
  const [port, setPort] = useState(preview.httpSuggestions?.portEnvironment ?? "PORT")
  const [health, setHealth] = useState(preview.httpSuggestions?.readinessPath ?? "/health")
  const [suggested, setSuggested] = useState(Boolean(preview.httpSuggestions))
  const [fixed, setFixed] = useState(previous?.data?.layout === "persistent-working-root")
  const [data, setData] = useState(previous?.data?.layout === "persistent-working-root" ? previous.data.paths.join("\n") :
    previous?.data?.bindings.map(item => [item.environment, item.path, item.format].join(" ")).join("\n") ?? "")
  const [environment, setEnvironment] = useState("")
  const [advanced, setAdvanced] = useState(Boolean(previous) || !preview.plan?.entrypoint || Boolean(preview.plan?.frontend))
  const [busy, setBusy] = useState(false)
  const [deployPhase, setDeployPhase] = useState<PythonDeploymentPhase | null>(null)
  const [deploying, setDeploying] = useState(false)
  const first = project.state === "not-provisioned" && !project.activeRelease && project.port === null
  const [uncertain, setUncertain] = useState(false)
  const [error, setError] = useState("")
  const flight = useRef(false)
  const disabled = !enabled || busy || uncertain
  const changeEntrypoint = (value: string) => {
    setEntrypoint(value)
    if (!suggested || value === preview.plan?.entrypoint) return
    if (host === preview.httpSuggestions?.hostEnvironment) setHost("HOST")
    if (port === preview.httpSuggestions?.portEnvironment) setPort("PORT")
    if (health === preview.httpSuggestions?.readinessPath) setHealth("/health")
    setSuggested(false)
  }
  const changeRequirements = (value: string) => {
    setRequirements(value)
    if (!packageHints || value === preview.plan?.requirementsFile) return
    if (packages === preview.guestPackageSuggestions.join("\n")) setPackages("")
    setPackageHints(false)
  }
  const stage = async (start: boolean) => {
    if (disabled || flight.current || (start && !first)) return
    setError("")
    setDeployPhase(null)
    setDeploying(false)
    let config: PythonStageConfig
    try {
      const runtime = reviewPythonRuntimeSelection(preview.paths, {
        source: { entrypoint: entrypoint.trim(), requirementsFile: requirements.trim() || null,
          frontendDirectory: frontend.trim() || null },
        profile: "debian12-arm64", guestPackages: lines(packages), entrypointArgs: lines(args),
        initializationArgs: lines(initialization).length ? lines(initialization) : null,
      })
      const http = reviewPythonHttpSelection({ hostEnvironment: host.trim(), portEnvironment: port.trim(), readinessPath: health.trim() })
      const reviewedData = reviewPythonDataSelection(preview.paths, runtime.profile, http,
        fixed ? { layout: "persistent-working-root", paths: lines(data) } : { layout: "environment", bindings: bindings(data) })
      if (frontend.trim() && !build.trim()) throw new Error("Review the frontend build script.")
      config = { runtime: { ...runtime, profile: "debian12-arm64" }, http, data: reviewedData,
        frontend: frontend.trim() ? { reviewedBuildScript: build, reviewedCommands: pairs(commands) } : null,
        environment: pairs(environment) }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Invalid Python settings.")
      return
    }
    flight.current = true
    setBusy(true)
    onBusy(true)
    try {
      setDeploying(start)
      let latest = await stagePythonSource(project, preview, config, token)
      if (start) {
        const next = latest.projects.find(item => item.id === project.id)
        if (!next?.candidateRelease) throw new Error("Staged source not verified.")
        const detail = await readPythonRelease(next.id, next.candidateRelease, token)
        await deployInitialPythonApplication(next, detail, token, suggestPythonDataDirectories(detail.data), setDeployPhase, catalog => { latest = catalog })
      }
      onStaged(latest, start)
    } catch {
      setUncertain(true)
      onUncertain?.()
      setError(start ? "Deployment could not be confirmed. Refresh and inspect Deployments and Logs before trying again." :
        "Staging could not be confirmed. Refresh and inspect the candidate before reviewing source again.")
    } finally {
      flight.current = false
      setBusy(false)
      onBusy(false)
    }
  }
  return <section aria-label="Python application configuration" className="space-y-3 border-t pt-3">
    <h3 className="font-semibold">Application configuration</h3>
    {deploying && (deployPhase ? <PythonDeploymentProgress phase={deployPhase} failed={!busy && uncertain} /> :
      <p role={busy ? "status" : "alert"} className="text-sm text-muted-foreground">{busy ? "Staging and verifying source…" : "Source staging was not confirmed."}</p>)}
    <p className="text-sm text-muted-foreground">{suggested ? "Settings suggested from the pinned source." : "Review the HTTP settings for this application."} If the app needs a database or initialization, configure it before starting.</p>
    {previous && <p className="text-sm text-muted-foreground">The pinned source and data paths are retained. Review custom values again; environment secrets are not copied.</p>}
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-sm">Python entrypoint<Input value={entrypoint} disabled={disabled} onChange={event => changeEntrypoint(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">Requirements file (optional)<Input value={requirements} disabled={disabled} onChange={event => changeRequirements(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">Host variable<Input value={host} disabled={disabled} onChange={event => setHost(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">Port variable<Input value={port} disabled={disabled} onChange={event => setPort(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">Readiness path<Input value={health} disabled={disabled} onChange={event => setHealth(event.target.value)} /></label>
    </div>
    <Button variant="outline" disabled={disabled} aria-expanded={advanced} onClick={() => setAdvanced(value => !value)}>{advanced ? "Hide advanced settings" : "Advanced settings"}</Button>
    {advanced && <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-sm">Frontend directory (optional)<Input value={frontend} disabled={disabled} onChange={event => { setFrontend(event.target.value); setBuild(""); setCommands("") }} /></label>
      {frontend.trim() && <>
        <label className="grid gap-1 text-sm">Frontend build script<Input value={build} disabled={disabled} onChange={event => { setBuild(event.target.value); setCommands("") }} /></label>
        <label className="grid gap-1 text-sm">Frontend build commands (command=package, one per line)<Textarea value={commands} disabled={disabled} onChange={event => setCommands(event.target.value)} /></label>
        <p className="text-sm text-muted-foreground">Review suggested commands from the pinned npm lockfile, or enter the required command mappings manually.</p>
      </>}
      <label className="grid gap-1 text-sm">Guest packages (one per line)<Textarea value={packages} disabled={disabled} onChange={event => setPackages(event.target.value)} />{packageHints && <span className="text-muted-foreground">Suggested from previously qualified Debian 12 ARM64 wheel prerequisites. Review before deployment.</span>}</label>
      <label className="grid gap-1 text-sm">Entrypoint arguments (one per line)<Textarea value={args} disabled={disabled} onChange={event => setArgs(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">Initialization arguments (optional, one per line)<Textarea value={initialization} disabled={disabled} onChange={event => setInitialization(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">Application environment (NAME=value, one per line)<Textarea value={environment} disabled={disabled} onChange={event => setEnvironment(event.target.value)} /></label>
    </div>}
    {advanced && <div className="space-y-2 border-t pt-3">
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={fixed} disabled={disabled} onChange={event => { setFixed(event.target.checked); setData("") }} />Use persistent working directory</label>
    <label className="grid gap-1 text-sm">{fixed ? "Persistent relative paths (one per line)" : "Data bindings (NAME relative/path path or sqlite-url)"}
      <Textarea value={data} disabled={disabled} onChange={event => setData(event.target.value)} />
    </label>
    </div>}
    {error && !deployPhase && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-2">
      {first && <Button disabled={disabled || !entrypoint.trim()} onClick={() => void stage(true)}>Deploy &amp; start</Button>}
      <Button variant={first ? "outline" : "default"} disabled={disabled || !entrypoint.trim()} onClick={() => void stage(false)}>
        {busy && !deploying ? "Saving configuration…" : "Save configuration & continue"}
      </Button>
    </div>
  </section>
}
