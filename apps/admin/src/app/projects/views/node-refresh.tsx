import { Button } from "@/components/ui/button"
import { RefreshCw } from "lucide-react"
import type { Project, RuntimeState, RuntimePlan } from "../node-project-client"
import type { NodeProjectController } from "../state/use-node-project-controller"
import { deploymentProgress } from "./node-deployment-progress"

export type NodeRefreshSample = {
  project: Project; runtime: RuntimeState; plan: RuntimePlan | null; executionEnabled: boolean
  accessMode: NodeProjectController["accessMode"]; ownerAuthorized: boolean
  progress: ReturnType<typeof deploymentProgress>
}

export function sameNodeRevision(before: Project, after: Project) {
  return before.id === after.id && before.candidateRelease === after.candidateRelease &&
    before.previousCandidate === after.previousCandidate && before.deploymentCount === after.deploymentCount &&
    before.state === after.state
}

export function refreshNodeWorkspace(controller: NodeProjectController, projectId?: string, onRefreshed?: () => void,
  onRuntimePending?: (sample: NodeRefreshSample | null) => void) {
  const { action, refresh, createPhase, setCreatePhase, setMessage, loadReleases, loadRuntime } = controller
  action(async () => {
    const previous = controller.selected
    // Capture only the verified pre-read presentation. Never feed this sample
    // into the controller or any operation/approval gate.
    if (previous && previous.id === projectId && controller.runtime) {
      onRuntimePending?.({
        project: previous, runtime: controller.runtime, plan: controller.plan,
        executionEnabled: controller.executionEnabled, accessMode: controller.accessMode,
        ownerAuthorized: controller.ownerAuthorized,
        progress: deploymentProgress({ ...controller, selected: previous }),
      })
    }
    try {
      const catalog = await refresh()
      const observed = catalog.find(project => project.id === projectId)
      if (!previous || !observed || !sameNodeRevision(previous, observed)) onRuntimePending?.(null)
      if (projectId && observed) await Promise.all([loadReleases(projectId), loadRuntime(projectId)])
    } finally { onRuntimePending?.(null) }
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
