import { Badge } from "@/components/ui/badge"
import { CardDescription } from "@/components/ui/card"
import { shortRelease } from "../node-project-display"
import type { SelectedNodeController } from "../state/use-node-project-controller"

export function NodeProjectSummary({ controller, compact = false }: { controller: SelectedNodeController; compact?: boolean }) {
  const { selected, runtime, health } = controller
  if (compact) return <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground" aria-label="Node runtime summary">
      <Badge variant={runtime?.state === "running" ? "secondary" : "outline"}>{runtime?.state ?? "Not checked"}</Badge>
      <span>Port: {runtime?.port ?? "Not assigned"}</span>
      {runtime?.activeRelease && <span title={runtime.activeRelease}>Release: {shortRelease(runtime.activeRelease)}</span>}
      {runtime && selected.candidateRelease && selected.candidateRelease !== runtime.activeRelease && <span>Update ready</span>}
      {health && <Badge variant="outline" role="status">HTTP: {health.ready === true ? "Ready" : health.ready === false ? "Not ready" : "Not probed"}</Badge>}
  </div>
  return <>
    <div><h1 className="text-xl font-semibold">{selected.name}</h1>
      <CardDescription aria-label="Node runtime summary">
        {runtime?.state ?? "unverified"} · Live: <span title={runtime?.activeRelease ?? undefined}>{shortRelease(runtime?.activeRelease)}</span> ·
        Prepared: <span title={selected.candidateRelease ?? undefined}>{shortRelease(selected.candidateRelease)}</span> ·
        HTTP readiness: {!health ? "not checked" : health.ready === null ? "not probed" : health.ready ? "ready" : "not ready"}
      </CardDescription></div>
  </>
}
