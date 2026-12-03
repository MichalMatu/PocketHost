import * as React from "react"
import { ContentLoading } from "@/components/content-loading"
import { RefreshStatus } from "@/components/refresh-status"
import { Badge } from "@/components/ui/badge"
import { DiagnosticSection } from "./diagnostic-section"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { protectedServiceSchema, type ProtectedServiceDiagnostic } from "@/lib/protected-service-schema"

type Service = ProtectedServiceDiagnostic["service"]
type MqttProbe = { state: "ready" | "not-ready" | "unverified"; reason: string; checkedAt: string | null }

function parseMqttProbe(value: unknown): MqttProbe {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("invalid-response")
  const data = value as Record<string, unknown>
  const reasons = {
    "mqtt-connack": "ready", "connect-refused": "not-ready",
    "mqtt-rejected": "not-ready", "unexpected-response": "not-ready",
    "transport-unavailable": "unverified",
  } as const
  if (data.version !== 1 || typeof data.checkedAt !== "string" ||
      !Number.isFinite(Date.parse(data.checkedAt)) || typeof data.reason !== "string" ||
      !Object.prototype.hasOwnProperty.call(reasons, data.reason) ||
      data.state !== reasons[data.reason as keyof typeof reasons])
    throw Error("invalid-response")
  return { state: reasons[data.reason as keyof typeof reasons], reason: data.reason, checkedAt: data.checkedAt }
}
const PANELS = [
  { service: "sshd", title: "SSH / sshd", mode: "ssh-diagnostics" },
  { service: "mosquitto", title: "Mosquitto / MQTT", mode: "mqtt-diagnostics" },
] as const

function ServiceCard({ service, title, mode, refreshToken }: {
  service: Service; title: string; mode: string; refreshToken: number
}) {
  const [data, setData] = React.useState<ProtectedServiceDiagnostic | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState(false)
  const [mqttProbe, setMqttProbe] = React.useState<MqttProbe | null>(null)
  const [mqttBusy, setMqttBusy] = React.useState(service === "mosquitto")
  React.useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve().then(() => {
      if (controller.signal.aborted) return
      setLoading(true)
      setError(false)
    })
    void fetch("/api/v1/termux-admin?mode=" + mode, {
      method: "GET", credentials: "same-origin", cache: "no-store",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
    }).then(async response => {
      if (!response.ok) throw Error("diagnostics-unavailable")
      const value = protectedServiceSchema.parse(await response.json() as unknown)
      if (value.service !== service) throw Error("service-mismatch")
      return value
    }).then(value => {
      if (!controller.signal.aborted) { setData(value); setLoading(false); setError(false) }
    }).catch(() => {
      if (!controller.signal.aborted) { setData(null); setLoading(false); setError(true) }
    })
    return () => controller.abort()
  }, [service, mode, refreshToken])

  React.useEffect(() => {
    if (service !== "mosquitto") return
    const controller = new AbortController()
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) { setMqttBusy(true) }
    })
    void fetch("/api/v1/termux-admin?mode=mqtt-loopback-health", {
      method: "GET", credentials: "same-origin", cache: "no-store",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
    }).then(async response => {
      if (!response.ok) throw Error("unavailable")
      return parseMqttProbe(await response.json() as unknown)
    }).then(value => {
      if (!controller.signal.aborted) { setMqttProbe(value); setMqttBusy(false) }
    }).catch(() => {
      if (!controller.signal.aborted) {
        setMqttProbe({ state: "unverified", reason: "Diagnostic unavailable", checkedAt: null })
        setMqttBusy(false)
      }
    })
    return () => controller.abort()
  }, [service, refreshToken])

  return <Card>
    <CardHeader>
      <CardTitle><h2>{title}</h2></CardTitle>
      <CardAction><Badge variant="outline">Protected · read-only</Badge></CardAction>
      {service === "sshd" && <CardDescription>System sshd is separate from the dedicated A8 listener.</CardDescription>}
    </CardHeader>
    <CardContent className="space-y-3 text-sm">
      <RefreshStatus pageRead={!mqttBusy} pending={loading || mqttBusy} error={error}>
        {error ? `${title} diagnostics unavailable. No service changes were made.` :
          data ? `Observed ${new Date(data.observedAt).toLocaleString()} · read-only` : `Reading ${title} diagnostics…`}
      </RefreshStatus>
      {(data || loading || service === "mosquitto") && <div className="grid gap-3 sm:grid-cols-3">
        {!data && loading && <>
          <ContentLoading />
          <ContentLoading />
          {service === "sshd" && <ContentLoading />}
        </>}
        {data && <>
          <div><p className="text-xs text-muted-foreground">Runit</p><p>{data.runit.state}{data.runit.uptimeSeconds !== null && " · " + data.runit.uptimeSeconds + "s"}</p></div>
          <div><p className="text-xs text-muted-foreground">Process</p><p>{data.process ? "PID " + data.process.pid + " · RSS " + (data.process.rssMiB === null ? "unavailable" : data.process.rssMiB + " MiB") : "Unverified"}</p></div>
          {service === "sshd" && <div><p className="text-xs text-muted-foreground">Application health</p><p>Unverified · runit is not a health check</p></div>}
        </>}
        {service === "mosquitto" && <div aria-label="MQTT protocol check">
          <p className="text-xs text-muted-foreground">MQTT · 127.0.0.1:1883</p>
          <p role="status" aria-busy={mqttBusy}>{mqttBusy && !mqttProbe ? "Checking…" : mqttProbe?.state === "ready"
            ? "Ready · CONNACK" : mqttProbe?.state === "not-ready"
              ? "Not ready" : "Protocol check unavailable"}</p>
          {mqttProbe && <p className="text-xs text-muted-foreground">
            {mqttProbe.state !== "ready" && mqttProbe.reason}
            {mqttProbe.checkedAt && (mqttProbe.state !== "ready" ? " · " : "") + new Date(mqttProbe.checkedAt).toLocaleTimeString()}
          </p>}
        </div>}
      </div>}
      {!data && loading && <ContentLoading rows={2} />}
      {data && <>
        {data.runit.error && <p className="text-xs text-muted-foreground">Runit diagnostic: {data.runit.error}</p>}
        {data.process && <p className="text-xs text-muted-foreground">Start ticks: {data.process.startTicks} · ownership unverified</p>}
        <DiagnosticSection title={"Configuration · " + data.config.state}
          count={data.config.error || data.config.truncated ? 0 : data.config.settings.length}>
          <p className="text-xs text-muted-foreground">Package config; runtime unverified.</p>
          {data.config.error && <p className="text-xs text-muted-foreground">Config diagnostic: {data.config.error}</p>}
          {data.config.settings.map((item, index) => <p key={index}>{item.name}: {item.value}</p>)}
          {data.config.truncated && <p className="text-xs text-muted-foreground">Configuration summary truncated.</p>}
          {data.config.settings.length === 0 && <p className="text-xs text-muted-foreground">No settings available.</p>}
        </DiagnosticSection>
        <DiagnosticSection title={"Log events · " + data.logs.state} count={data.logs.error ? 0 : data.logs.events.length}>
          {data.logs.error && <p className="text-xs text-muted-foreground">Log diagnostic: {data.logs.error}</p>}
          {data.logs.events.length === 0 && <p className="text-xs text-muted-foreground">No recognized events.</p>}
          {data.logs.events.map((event, index) => <p key={index}>{event.kind} · {event.timestamp ? new Date(event.timestamp).toLocaleString() : "time unavailable"}</p>)}
        </DiagnosticSection>
      </>}
    </CardContent>
  </Card>
}

/** Each dedicated page queries only its own protected service. */
export function ProtectedServicePanel({ service, refreshToken = 0 }: {
  service: Service; refreshToken?: number
}) {
  const entry = PANELS.find(item => item.service === service)
  return entry ? <ServiceCard key={entry.service} {...entry} refreshToken={refreshToken} /> : null
}

export function ProtectedServicePanels({ refreshToken = 0 }: { refreshToken?: number }) {
  return <>{PANELS.map(item => <ServiceCard key={item.service} {...item} refreshToken={refreshToken} />)}</>
}
