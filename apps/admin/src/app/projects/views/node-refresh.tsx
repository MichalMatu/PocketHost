import { Button } from "@/components/ui/button"
import { RefreshCw } from "lucide-react"
import type { RuntimeState } from "../node-project-client"
import type { NodeProjectController } from "../state/use-node-project-controller"

export function refreshNodeWorkspace(controller: NodeProjectController, projectId?: string, onRefreshed?: () => void,
  onRuntimePending?: (runtime: RuntimeState | null) => void) {
  const { action, refresh, createPhase, setCreatePhase, setMessage, loadReleases, loadRuntime } = controller
  action(async () => {
    const catalog = await refresh()
    const observed = catalog.find(project => project.id === projectId)
    if (projectId && observed) {
      const previous = controller.selected
      // Presentation only; a changed revision or failed catalog never retains an old sample.
      if (previous?.id === projectId && previous.candidateRelease === observed.candidateRelease &&
          previous.previousCandidate === observed.previousCandidate && previous.deploymentCount === observed.deploymentCount &&
          previous.state === observed.state) onRuntimePending?.(controller.runtime)
      try {
        await Promise.all([loadReleases(projectId), loadRuntime(projectId)])
      } finally { onRuntimePending?.(null) }
    }
    onRefreshed?.()
    if (createPhase === "unknown") {
      setCreatePhase("idle")
      setMessage("Catalog refreshed. Check existing projects before creating another.")
    }
  })
}

export function NodeRefresh({ controller, projectId }: { controller: NodeProjectController; projectId?: string }) {
  return <Button variant="outline" disabled={controller.busy}
    onClick={() => refreshNodeWorkspace(controller, projectId)}><RefreshCw aria-hidden="true" />Refresh</Button>
}
