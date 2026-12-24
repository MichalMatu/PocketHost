import { hostingHttpLabel, hostingProcessLabel, hostingSourceLabel } from "@/app/hosting/hosting-status"
import type { ReactNode } from "react"
import { Badge } from "@/components/ui/badge"
import { CardDescription } from "@/components/ui/card"
import { shortRelease } from "../node-project-display"
import type { SelectedNodeController } from "../state/use-node-project-controller"

export function NodeProjectSummary({ controller, compact = false, httpStatus }: { controller: SelectedNodeController; compact?: boolean; httpStatus?: ReactNode }) {
  const { selected, runtime, health } = controller
  if (compact) return <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground" aria-label="Node runtime summary">
      <span className="inline-flex items-center gap-1">Process:
        <Badge variant={runtime?.state === "running" ? "secondary" : "outline"}>{hostingProcessLabel(runtime?.state)}</Badge>
      </span>
      <span>Port: {runtime ? runtime.port ?? "Not assigned" : "Unknown"}</span>
      {runtime?.activeRelease && selected.candidateRelease && selected.candidateRelease !== runtime.activeRelease
        ? <span>Update pending</span>
        : !runtime?.activeRelease && <span>{hostingSourceLabel(Boolean(selected.candidateRelease))}</span>}
      {httpStatus}
  </div>
  return <>
    <div><h1 className="text-xl font-semibold">{selected.name}</h1>
      <CardDescription aria-label="Node runtime summary">
        Process: {hostingProcessLabel(runtime?.state)} · Live: <span title={runtime?.activeRelease ?? undefined}>{shortRelease(runtime?.activeRelease)}</span> ·
        Prepared: <span title={selected.candidateRelease ?? undefined}>{shortRelease(selected.candidateRelease)}</span> ·
        HTTP readiness: {hostingHttpLabel(health ? health.ready ?? "not-probed" : null, false).toLowerCase()}
      </CardDescription></div>
  </>
}
