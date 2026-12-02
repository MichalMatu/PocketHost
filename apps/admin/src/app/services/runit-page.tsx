import * as React from "react"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { RunitServiceActions } from "@/app/termux/admin-actions"

export default function RunitServicesPage() {
  const [refreshToken, setRefreshToken] = React.useState(0)
  const [refreshDisabled, setRefreshDisabled] = React.useState(true)
  return (
    <StandardPageLayout title="Runit services" refreshDisabled={refreshDisabled}
      onRefresh={() => setRefreshToken(value => value + 1)}>
      <RunitServiceActions mode="lifecycle" refreshToken={refreshToken}
        onRefreshDisabledChange={setRefreshDisabled} />
    </StandardPageLayout>
  )
}
