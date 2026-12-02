import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { HostingWorkloads } from "@/app/termux/hosting-workloads"
import { RunitHealthPanel } from "@/app/termux/runit-health"
import { CoreServicesHealthPanel } from "@/app/termux/core-services-health"

export default function ServiceHealthChecksPage() {
  return <StandardPageLayout title="Health checks">
    <CoreServicesHealthPanel />
    <HostingWorkloads view="health" />
    <RunitHealthPanel />
  </StandardPageLayout>
}
