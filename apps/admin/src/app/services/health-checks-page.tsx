import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { RunitHealthPanel } from "@/app/termux/runit-health"
import { CoreServicesHealthPanel } from "@/app/termux/core-services-health"

export default function ServiceHealthChecksPage() {
  return <StandardPageLayout title="Health checks">
    <CoreServicesHealthPanel />
    <RunitHealthPanel />
  </StandardPageLayout>
}
