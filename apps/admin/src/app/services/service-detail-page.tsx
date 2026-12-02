import * as React from "react"
import { Link, useParams } from "react-router-dom"
import { buttonVariants } from "@/components/ui/button"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PublicAccessPanel } from "@/components/public-access-panel"
import { CloudflareTunnelPanel } from "@/app/termux/cloudflare-panel"
import { ProtectedServicePanel } from "@/app/termux/protected-services-panel"
import { LocalAgentOperationsPanel } from "@/app/local-agent/operations-panel"
import { diagnosticServices, type DiagnosticServiceId } from "@/config/service-workspaces"

export default function ServiceDetailPage({ service: selectedService }: {
  service?: DiagnosticServiceId
}) {
  // The explicit routes supply service; the legacy parameter is an unknown-slug fallback.
  const { serviceId } = useParams()
  const [refreshToken, setRefreshToken] = React.useState(0)
  const item = diagnosticServices.find(entry => entry.id === (selectedService ?? serviceId))
  const service = item?.id ?? null

  return <StandardPageLayout title={item?.title ?? "Unknown service"}
    onRefresh={item ? () => setRefreshToken(value => value + 1) : undefined}>
      {!item && <Card>
        <CardHeader><CardTitle><h2>Unknown service</h2></CardTitle></CardHeader>
        <CardContent><p role="alert" className="text-sm text-muted-foreground">
          Unknown service. No diagnostics were requested.
        </p></CardContent>
      </Card>}
      {service === "cloudflare" && <>
        <CloudflareTunnelPanel refreshToken={refreshToken} />
        <PublicAccessPanel standalone />
      </>}
      {service === "ssh" && <>
        <LocalAgentOperationsPanel scope="ssh" refreshToken={refreshToken} />
        <Card>
          <CardHeader><CardTitle><h2>SSH connections</h2></CardTitle></CardHeader>
          <CardContent><Link to="/terminal?view=ssh" className={buttonVariants({ variant: "outline" })}>Manage saved connections</Link></CardContent>
        </Card>
        <ProtectedServicePanel service="sshd" refreshToken={refreshToken} />
      </>}
      {service === "mqtt" && <ProtectedServicePanel service="mosquitto" refreshToken={refreshToken} />}
      {item && <nav aria-label="Service navigation"><Link to="/services/runit" className={buttonVariants({ variant: "outline" })}>Back to Runit</Link></nav>}
  </StandardPageLayout>
}
