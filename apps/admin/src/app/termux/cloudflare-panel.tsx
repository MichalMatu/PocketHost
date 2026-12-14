import * as React from "react"
import { ContentLoading } from "@/components/content-loading"
import { RefreshStatus } from "@/components/refresh-status"
import { DiagnosticSection } from "./diagnostic-section"
import { Badge } from "@/components/ui/badge"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { cloudflareTunnelSchema, type CloudflareTunnelDiagnostic } from "@/lib/cloudflare-tunnel-schema"

export function CloudflareTunnelPanel({ refreshToken = 0 }: { refreshToken?: number }) {
  const [data, setData] = React.useState<CloudflareTunnelDiagnostic | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState(false)
  React.useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) { setLoading(true); setError(false) }
    })
    void fetch("/api/v1/termux-admin?mode=cloudflare-diagnostics", {
      method: "GET", credentials: "same-origin", cache: "no-store",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
    }).then(async response => {
      if (!response.ok) throw Error("unavailable")
      return cloudflareTunnelSchema.parse(await response.json() as unknown)
    }).then(value => {
      if (!controller.signal.aborted) { setData(value); setError(false); setLoading(false) }
    }).catch(() => {
      if (!controller.signal.aborted) { setData(null); setError(true); setLoading(false) }
    })
    return () => controller.abort()
  }, [refreshToken])
  const binary = data?.binary?.state ?? "unverified"
  const hasConfig = data?.config.state === "ok" &&
    data.config.tunnelDeclared && data.config.credentialsFileDeclared
  const hasService = data?.runit.state === "running" || data?.runit.state === "stopped"
  const localReady = binary === "available" && hasConfig && hasService
  const absentConfig = data?.config.error === "not-found" && data.runit.state === "stopped" && !data.process && !data.runit.error && (data.logs.error === "not-found" || (data.logs.state === "ok" && data.logs.events.length === 0))
  return <Card>
    <CardHeader>
      <CardTitle><h2>Local connector</h2></CardTitle>
      <CardAction><Badge variant="outline">Protected · read-only</Badge></CardAction>
    </CardHeader>
    <CardContent className="space-y-3 text-sm">
      <RefreshStatus pageRead pending={loading}>
        {error ? "Cloudflare Tunnel diagnostics unavailable." :
          data ? `Observed ${new Date(data.observedAt).toLocaleString()} · read-only` : <span className="sr-only">Reading Cloudflare Tunnel diagnostics…</span>}
      </RefreshStatus>
      {!data && loading && <ContentLoading rows={3} />}
      {data && <>
        {absentConfig ? <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <p className="font-medium">Local connector not configured</p>
            <p className="text-xs text-muted-foreground">Optional if a different LAN host provides the tunnel.</p>
          </div>
          <p className="text-sm text-muted-foreground">cloudflared: {binary === "available" ? "installed" : binary === "missing" ? "not installed" : "unverified"}</p>
        </div> : <>
        <section aria-label="Cloudflare setup readiness" className="space-y-3 border-t pt-3">
          <h3 className="font-medium">
            {localReady ? "Local A8 connector detected · edge unverified" : "Local A8 connector not configured (optional)"}
          </h3>
          <div className="grid gap-2 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs text-muted-foreground">cloudflared binary</p>
              <strong>{binary === "available" ? "Installed" :
                binary === "missing" ? "Not installed" : "Not verified"}</strong>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Named tunnel configuration</p>
              <strong>{hasConfig ? "Declared" :
                data.config.state !== "ok" ? "Not available" : "Incomplete"}</strong>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Service registration</p>
              <strong>{hasService ? "Detected" : "Not verified"}</strong>
            </div>
          </div>

        </section>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><p className="text-xs text-muted-foreground">Runit status</p><p>{data.runit.state}{data.runit.uptimeSeconds === null ? "" : " · " + data.runit.uptimeSeconds + "s"}</p></div>
          <div><p className="text-xs text-muted-foreground">Process</p><p>{data.process ? "PID " + data.process.pid + " · RSS " + (data.process.rssMiB === null ? "unavailable" : data.process.rssMiB + " MiB") : "Unverified"}</p></div>
          <div><p className="text-xs text-muted-foreground">Connections</p><p>Unverified · last log event: {data.connections.lastEvent}</p></div>
        </div>
        {data.runit.error && <p className="text-xs text-muted-foreground">Runit diagnostic: {data.runit.error}</p>}
        <p className="text-xs text-muted-foreground">Local observations only; edge connectivity and remote DNS are unverified.</p>
        <DiagnosticSection title={"Configuration · " + data.config.state}
          count={data.config.error || data.config.truncated ? 0 : data.config.ingress.length}>
          {data.config.error && <p className="text-xs text-muted-foreground">Config diagnostic: {data.config.error}</p>}
          {data.config.state === "ok" && <p className="text-xs text-muted-foreground">
            Tunnel declared: {data.config.tunnelDeclared ? "yes" : "no"} ·
            Credential reference declared: {data.config.credentialsFileDeclared ? "yes" : "no"}
          </p>}
          {data.config.ingress.length === 0 && <p className="text-xs text-muted-foreground">No verified domain routes in the available configuration.</p>}
          {data.config.ingress.length > 0 && <div className="divide-y">
            {data.config.ingress.map(route => <div key={route.hostname} className="flex flex-wrap items-center justify-between gap-2 py-1">
              <span>{route.hostname}</span><Badge variant="outline">{route.backend}</Badge>
            </div>)}
          </div>}
          {data.config.truncated && <p className="text-xs text-muted-foreground">Only the first 12 validated hostnames are shown.</p>}
        </DiagnosticSection>
        <DiagnosticSection title={"Log events · " + data.logs.state} count={data.logs.error ? 0 : data.logs.events.length}>
          {data.logs.error && <p className="text-xs text-muted-foreground">Log diagnostic: {data.logs.error}</p>}
          {data.logs.events.length === 0 && <p className="text-xs text-muted-foreground">No recognized events.</p>}
          {data.logs.events.map((event, index) => <div key={index} className="flex flex-wrap justify-between gap-2 text-xs">
            <span>{event.kind}</span><span>{event.timestamp ? new Date(event.timestamp).toLocaleString() : "time unavailable"}</span>
          </div>)}
        </DiagnosticSection>
        </>}
        <p className="text-xs text-muted-foreground">Do not expose the unauthenticated admin panel to the Internet.</p>
      </>}
    </CardContent>
  </Card>
}
