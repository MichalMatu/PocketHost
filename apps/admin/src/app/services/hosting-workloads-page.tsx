import * as React from "react"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { HostingWorkloads } from "@/app/termux/hosting-workloads"

export default function HostingServicesPage() {
  const [refreshToken, setRefreshToken] = React.useState(0)
  return <StandardPageLayout title="Hosting workloads" onRefresh={() => setRefreshToken(value => value + 1)}>
    <HostingWorkloads view="inventory" refreshToken={refreshToken} toolbarRefresh />
  </StandardPageLayout>
}
