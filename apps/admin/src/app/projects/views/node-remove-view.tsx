import { NodeProjectRemoval } from "../node-project-removal"
import { removeNodeProject } from "../actions/node-catalog-actions"
import type { SelectedNodeController } from "../state/use-node-project-controller"

export function NodeRemoveView({ controller, onRemoved, standalone = false }: { controller: SelectedNodeController; onRemoved?: () => void; standalone?: boolean }) {
  const { selected, runtime, busy, ownerAuthorized, catalogState, action, token } = controller
  return <>
    <NodeProjectRemoval standalone={standalone} project={selected} runtime={runtime} token={token} disabled={busy || !ownerAuthorized || catalogState !== "ready"}
      onRemove={() => action(async () => {
        await removeNodeProject(controller, onRemoved)
      })} onDelete={review => action(async () => {
        await removeNodeProject(controller, onRemoved, review)
      })} />
  </>
}
