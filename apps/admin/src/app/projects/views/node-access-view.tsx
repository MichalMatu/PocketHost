import { HostingAccessNotice } from "../../security/hosting-access-notice"
import type { NodeProjectController } from "../state/use-node-project-controller"

export function NodeAccessView({ controller }: { controller: NodeProjectController; showTrusted?: boolean }) {
  if (controller.catalogState !== "ready" || controller.accessMode !== "protected" || controller.ownerAuthorized) return null
  return <HostingAccessNotice />
}
