import { isProtectedPanelEntry } from "@/app/security/protected-panel-entry"
import * as React from "react"
import { PanelAuthContext } from "@/app/security/panel-auth-client"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { TermuxDiagnosticsNavigation } from "@/app/termux/diagnostics-navigation"
import { RunitServiceActions } from "@/app/termux/admin-actions"

export default function RunitServicesPage() {
  const remoteEntry = isProtectedPanelEntry(React.useContext(PanelAuthContext)?.status)
  const [refreshToken, setRefreshToken] = React.useState(0)
  const [refreshDisabled, setRefreshDisabled] = React.useState(true)
  return (
    <StandardPageLayout title="Runit services" refreshDisabled={refreshDisabled}
      onRefresh={() => {
        if (refreshDisabled) return
        setRefreshDisabled(true)
        setRefreshToken(value => value + 1)
      }}>
      <TermuxDiagnosticsNavigation active="runit" />
      {remoteEntry && <p className="text-sm text-muted-foreground">Read raw service logs on the local panel.</p>}
      <RunitServiceActions mode="combined" refreshToken={refreshToken}
        onRefreshDisabledChange={setRefreshDisabled} />
    </StandardPageLayout>
  )
}
