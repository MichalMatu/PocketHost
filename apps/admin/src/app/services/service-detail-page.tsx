import * as React from "react"
import { useParams } from "react-router-dom"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { StaticPublicAccessPanel } from "@/app/sites/static-public-access-panel"
import { CloudflareAccountPanel } from "@/app/termux/cloudflare-account-panel"
import { CloudflareTunnelPanel } from "@/app/termux/cloudflare-panel"
import { ProtectedServicePanel } from "@/app/termux/protected-services-panel"
import { LocalAgentOperationsPanel } from "@/app/local-agent/operations-panel"
import { ServiceNavigation } from "./service-navigation"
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
      {item && <ServiceNavigation active={item.url} />}
      {!item && <Card>
        <CardHeader><CardTitle><h2>Unknown service</h2></CardTitle></CardHeader>
        <CardContent><p role="alert" className="text-sm text-muted-foreground">
          Unknown service. No diagnostics were requested.
        </p></CardContent>
      </Card>}
      {service === "cloudflare" && <>
        <CloudflareAccountPanel refreshToken={refreshToken} />
        <CloudflareTunnelPanel refreshToken={refreshToken} />
        <StaticPublicAccessPanel refreshToken={refreshToken} />
        <StaticPublicAccessPanel kind="node" refreshToken={refreshToken} />
        <StaticPublicAccessPanel kind="python" refreshToken={refreshToken} />
      </>}
      {service === "ssh" && <>
        <LocalAgentOperationsPanel scope="ssh" refreshToken={refreshToken} />
        <ProtectedServicePanel service="sshd" refreshToken={refreshToken} />
      </>}
      {service === "mqtt" && <ProtectedServicePanel service="mosquitto" refreshToken={refreshToken} />}
  </StandardPageLayout>
}
