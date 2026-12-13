import * as React from "react"
import { WorkspaceNavigation } from "@/components/workspace-navigation"
import { settingsWorkspaceItems } from "@/config/management-workspaces"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { TermuxBootObservation } from "./boot-observation"

export default function PlatformPage() {
  const [refreshId, setRefreshId] = React.useState(0)
  return <StandardPageLayout title="Platform" onRefresh={() => setRefreshId(id => id + 1)}>
    <WorkspaceNavigation label="Settings sections" items={settingsWorkspaceItems} active="/settings/platform" />
    <TermuxBootObservation refreshToken={refreshId} />
  </StandardPageLayout>
}
