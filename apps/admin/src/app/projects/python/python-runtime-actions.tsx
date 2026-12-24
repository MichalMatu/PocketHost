import { useRef, useState } from "react"
import { Play, RotateCw, Square } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PythonApplicationAccess } from "./python-application-access"
import { applyPythonDeployment, PythonPublicationBlocksStart, PythonPublicationBlocksStop, type PythonCatalog, type PythonProject } from "./python-project-client"

type Action = "start" | "restart" | "stop" | "recover-start"

export function PythonRuntimeActions({ project, token, enabled, readable = enabled, refreshVersion, onChanged, onBusy, onUncertain, onPublicAccess, stopOnly = false }: {
  project: PythonProject; token: string; enabled: boolean; readable?: boolean; refreshVersion: number
  stopOnly?: boolean
  onChanged: (catalog: PythonCatalog) => void; onBusy: (busy: boolean) => void; onUncertain: (action: Action) => void; onPublicAccess: () => void
}) {
  const flight = useRef(false)
  const [pending, setPending] = useState<Action | null>(null)
  const [blockedStopVersion, setBlockedStopVersion] = useState<number | null>(null)
  const [blockedStartVersion, setBlockedStartVersion] = useState<number | null>(null)
  const startBlocked = blockedStartVersion === refreshVersion
  const stopBlocked = blockedStopVersion === refreshVersion
  const disabled = !enabled || pending !== null
  const run = async (action: Action) => {
    if (disabled || flight.current || (action === "stop" && stopBlocked) || (action === "start" && startBlocked) || !project.activeRelease ||
        (action === "recover-start" ? project.state !== "unknown" || project.activeRelease !== project.lastGoodRelease :
          action === "start" ? project.state !== "stopped" :
          action === "stop" ? project.state !== "running" && project.state !== "unknown" :
            project.state !== "running")) return
    flight.current = true
    setPending(action)
    onBusy(true)
    try { onChanged(await applyPythonDeployment(project, action, token)) }
    catch (error) {
      if (error instanceof PythonPublicationBlocksStop) setBlockedStopVersion(refreshVersion)
      else if (action === "start" && error instanceof PythonPublicationBlocksStart) setBlockedStartVersion(refreshVersion)
      else onUncertain(action)
    }
    finally { flight.current = false; setPending(null); onBusy(false) }
  }
  const stop = (project.state === "running" || project.state === "unknown") && <Button variant="outline"
    disabled={disabled || stopBlocked} onClick={() => void run("stop")}>
    <Square aria-hidden="true" />{project.state === "unknown" ? "Stop and verify" : "Stop"}
  </Button>
  const actions = stopOnly ? stop : <>
    {project.state === "unknown" && project.activeRelease === project.lastGoodRelease && <Button disabled={disabled} onClick={() => void run("recover-start")}>
      <Play aria-hidden="true" />Check and start
    </Button>}
    {project.state === "stopped" && <Button disabled={disabled || startBlocked} onClick={() => void run("start")}>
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
      token={token} enabled={readable && pending === null} allowOpen={!disabled} actions={actions} /> :
      <div className="flex flex-wrap gap-2">{actions}</div>}
    {stopBlocked && <p role="alert" className="text-sm text-destructive">
      Stop was blocked until public access is confirmed off.
    </p>}
    {startBlocked && <p role="alert" className="text-sm text-destructive">Start was blocked until public access is confirmed off.</p>}
    {(stopBlocked || startBlocked) && <Button variant="outline" disabled={disabled} onClick={onPublicAccess}>Open Public access</Button>}
    {pending && <p role="status" className="text-sm text-muted-foreground">Host operation in progress…</p>}
  </section>
}
