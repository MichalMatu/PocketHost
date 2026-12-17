import { useRef, useState } from "react"
import { Play, RotateCw, Square } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PythonApplicationAccess } from "./python-application-access"
import { applyPythonDeployment, type PythonCatalog, type PythonProject } from "./python-project-client"

type Action = "start" | "restart" | "stop" | "recover-start"

export function PythonRuntimeActions({ project, token, enabled, refreshVersion, onChanged, onBusy, onUncertain, stopOnly = false }: {
  project: PythonProject; token: string; enabled: boolean; refreshVersion: number
  stopOnly?: boolean
  onChanged: (catalog: PythonCatalog) => void; onBusy: (busy: boolean) => void; onUncertain: () => void
}) {
  const flight = useRef(false)
  const [pending, setPending] = useState<Action | null>(null)
  const disabled = !enabled || pending !== null
  const run = async (action: Action) => {
    if (disabled || flight.current || !project.activeRelease ||
        (action === "recover-start" ? project.state !== "unknown" || project.activeRelease !== project.lastGoodRelease :
          action === "start" ? project.state !== "stopped" :
          action === "stop" ? project.state !== "running" && project.state !== "unknown" :
            project.state !== "running")) return
    flight.current = true
    setPending(action)
    onBusy(true)
    try { onChanged(await applyPythonDeployment(project, action, token)) }
    catch { onUncertain() }
    finally { flight.current = false; setPending(null); onBusy(false) }
  }
  const stop = (project.state === "running" || project.state === "unknown") && <Button variant="outline"
    disabled={disabled} onClick={() => void run("stop")}>
    <Square aria-hidden="true" />{project.state === "unknown" ? "Stop and verify" : "Stop"}
  </Button>
  const actions = stopOnly ? stop : <>
    {project.state === "unknown" && project.activeRelease === project.lastGoodRelease && <Button disabled={disabled} onClick={() => void run("recover-start")}>
      <Play aria-hidden="true" />Check and start
    </Button>}
    {project.state === "stopped" && <Button disabled={disabled} onClick={() => void run("start")}>
      <Play aria-hidden="true" />Start
    </Button>}
    {project.state === "running" && <>
      <Button variant="outline" disabled={disabled} onClick={() => void run("restart")}>
        <RotateCw aria-hidden="true" />Restart
      </Button>
    </>}
    {stop}
  </>
  return <section aria-label="Python runtime actions" className="space-y-2" aria-busy={pending !== null}>
    {project.state === "running" && !stopOnly ? <PythonApplicationAccess key={refreshVersion} project={project}
      token={token} enabled={!disabled} actions={actions} /> :
      <div className="flex flex-wrap gap-2">{actions}</div>}
    {pending && <p role="status" className="text-sm text-muted-foreground">Host operation in progress…</p>}
  </section>
}
