import * as React from "react"
import { Link } from "react-router-dom"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { cloudflareTunnelSchema, type CloudflareTunnelDiagnostic } from "@/lib/cloudflare-tunnel-schema"

export function CloudflareTunnelPanel({ refreshToken = 0 }: { refreshToken?: number }) {
  const [data, setData] = React.useState<CloudflareTunnelDiagnostic | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState(false)
  React.useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) setLoading(true)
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
  return <Card>
    <CardHeader>
      <CardTitle><h2>Cloudflare Tunnel / cloudflared</h2></CardTitle>
      <CardAction><Badge variant="outline">Protected · read-only</Badge></CardAction>
    </CardHeader>
    <CardContent className="space-y-3 text-sm">
      {loading && <p role="status">Reading Cloudflare Tunnel diagnostics…</p>}
      {error && <p role="alert">Cloudflare Tunnel diagnostics unavailable. No services were changed.</p>}
      {data && !loading && <>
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
          {!localReady && <p className="text-xs text-muted-foreground">
            A local connector is optional if another LAN host provides the tunnel.{" "}
            <Link to="/packages" className={buttonVariants({ variant: "link" })}>Packages & Software</Link>
          </p>}
        </section>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><p className="text-xs text-muted-foreground">Runit status</p><p>{data.runit.state} · {data.runit.uptimeSeconds === null ? "uptime unavailable" : data.runit.uptimeSeconds + "s"}</p></div>
          <div><p className="text-xs text-muted-foreground">Process</p><p>{data.process ? "PID " + data.process.pid + " · RSS " + (data.process.rssMiB === null ? "unavailable" : data.process.rssMiB + " MiB") : "Unverified"}</p></div>
          <div><p className="text-xs text-muted-foreground">Connections</p><p>Unverified · last log event: {data.connections.lastEvent}</p></div>
        </div>
        {data.runit.error && <p className="text-xs text-muted-foreground">Runit diagnostic: {data.runit.error}</p>}
        <p className="text-xs text-muted-foreground">Local observations only; edge connectivity and remote DNS are unverified.</p>
        <details className="space-y-2 border-t pt-3">
          <summary className="cursor-pointer font-medium">Configuration · {data.config.state}</summary>
          {data.config.error && <p className="text-xs text-muted-foreground">Config diagnostic: {data.config.error}</p>}
          {data.config.state === "ok" && <p className="text-xs text-muted-foreground">
            Tunnel declared: {data.config.tunnelDeclared ? "yes" : "no"} ·
            Credential reference declared: {data.config.credentialsFileDeclared ? "yes" : "no"}
          </p>}
          {data.config.ingress.length === 0 && <p className="text-xs text-muted-foreground">No verified domain routes in the available configuration.</p>}
          {data.config.ingress.map(route => <div key={route.hostname} className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 py-1">
            <span>{route.hostname}</span><Badge variant="outline">{route.backend}</Badge>
          </div>)}
          {data.config.truncated && <p className="text-xs text-muted-foreground">Only the first 12 validated hostnames are shown.</p>}
        </details>
        <details className="space-y-2 border-t pt-3">
          <summary className="cursor-pointer font-medium">Log events · {data.logs.state}</summary>
          {data.logs.error && <p className="text-xs text-muted-foreground">Log diagnostic: {data.logs.error}</p>}
          {data.logs.events.length === 0 && <p className="text-xs text-muted-foreground">No classified events available.</p>}
          {data.logs.events.map((event, index) => <div key={index} className="flex flex-wrap justify-between gap-2 text-xs">
            <span>{event.kind}</span><span>{event.timestamp ? new Date(event.timestamp).toLocaleString() : "time unavailable"}</span>
          </div>)}
          <p className="text-xs text-muted-foreground">Only event types and verified timestamps are exposed; raw logs and credential values stay on the device.</p>
        </details>
        <p className="text-xs text-muted-foreground">Do not expose the unauthenticated admin panel to the Internet.</p>
      </>}
    </CardContent>
  </Card>
}
