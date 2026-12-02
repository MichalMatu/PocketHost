import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { RunitHealthPanel } from "@/app/termux/runit-health"

export default function ServiceHealthChecksPage() {
  return <StandardPageLayout title="Health checks">
    <RunitHealthPanel />
  </StandardPageLayout>
}
