import { Button } from "@/components/ui/button"
import type { NodeProjectController } from "../state/use-node-project-controller"

export function NodeHostDiagnosticsView({ controller }: { controller: NodeProjectController }) {
  const { busy, catalogState, action, checkTools, inspectRegistries } = controller
  return <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy || catalogState !== "ready"}
          onClick={() => action(async () => {
            await checkTools()
          })}>Check Node tools</Button>
        <Button variant="outline" disabled={busy || catalogState !== "ready"} onClick={() => action(async () => {
          await inspectRegistries()
        })}>Inspect hosting registries</Button>
  </div>
}
