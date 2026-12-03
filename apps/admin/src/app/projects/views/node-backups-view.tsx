import type { ReactNode } from "react"
import { NodeBackupPanel } from "../node-backup-panel"
import type { NodeProjectController } from "../state/use-node-project-controller"

export function NodeBackupsView({ controller, standalone = false, back, feedback, autoInspect = false, refreshVersion = 0 }: {
  controller: NodeProjectController; standalone?: boolean; back?: ReactNode; feedback?: ReactNode; autoInspect?: boolean; refreshVersion?: number
}) {
  const { catalogState, ownerAuthorized, busy, action, getJson, setMessage } = controller
  return <>
    <NodeBackupPanel standalone={standalone} back={back} feedback={feedback} autoInspect={autoInspect} refreshVersion={refreshVersion} key={String(catalogState === "ready") + ":" + String(ownerAuthorized) + ":" + (autoInspect ? "auto" : refreshVersion)}
       catalogReady={catalogState === "ready"} ownerAuthorized={ownerAuthorized}
      busy={busy} action={action} getJson={getJson} onMessage={setMessage} />
  </>
}
