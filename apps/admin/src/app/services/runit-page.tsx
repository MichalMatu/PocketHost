import * as React from "react"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { DiagnosticsSectionNavigation, TermuxDiagnosticsNavigation } from "@/app/termux/diagnostics-navigation"
import { RunitServiceActions } from "@/app/termux/admin-actions"

export default function RunitServicesPage() {
  const [refreshToken, setRefreshToken] = React.useState(0)
  const [refreshDisabled, setRefreshDisabled] = React.useState(true)
  return (
    <StandardPageLayout title="Runit services" refreshDisabled={refreshDisabled}
      onRefresh={() => {
        if (refreshDisabled) return
        setRefreshDisabled(true)
        setRefreshToken(value => value + 1)
      }}>
      <TermuxDiagnosticsNavigation />
      <RunitServiceActions mode="combined" refreshToken={refreshToken}
        sectionNavigation={<DiagnosticsSectionNavigation active="services" />}
        onRefreshDisabledChange={setRefreshDisabled} />
    </StandardPageLayout>
  )
}
