import type { NodeProjectController } from "../state/use-node-project-controller"
import { refreshNodeWorkspace } from "./node-refresh-state"
import { Button } from "@/components/ui/button"
import { RefreshCw } from "lucide-react"
export function NodeRefresh({ controller, projectId }: { controller: NodeProjectController; projectId?: string }) {
  return <Button variant="outline" disabled={controller.busy}
    onClick={() => refreshNodeWorkspace(controller, projectId)}><RefreshCw aria-hidden="true" />Refresh</Button>
}
