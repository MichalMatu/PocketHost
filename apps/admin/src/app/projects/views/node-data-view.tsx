import { NodeDataPanel } from "../node-data-panel"
import type { NodeProjectController } from "../state/use-node-project-controller"

export function NodeDataView({ controller, standalone = false }: { controller: NodeProjectController; standalone?: boolean }) {
  const { selected, ownerAuthorized, busy, action, getJson, setMessage, releases, releasesChecked, releasesLoading, releasesError } = controller
  return <>
    <NodeDataPanel standalone={standalone} key={(selected?.id ?? "none") + ":" + String(ownerAuthorized)}
       projectId={selected?.id ?? null} ownerAuthorized={ownerAuthorized}
      migrationReleases={releasesChecked && !releasesLoading && !releasesError ? releases : []}
      busy={busy} action={action} getJson={getJson} onMessage={setMessage} />
  </>
}
