import * as React from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { pageActionClass } from "@/components/layouts/standard-page-layout"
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
  const [mqttBusy, setMqttBusy] = React.useState(false)
  React.useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve().then(() => {
      if (controller.signal.aborted) return
      setLoading(true)
      setData(null)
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

  const checkMqtt = async () => {
    if (mqttBusy || service !== "mosquitto") return
    setMqttBusy(true)
    setMqttProbe(null)
    try {
      const response = await fetch("/api/v1/termux-admin?mode=mqtt-loopback-health", {
        credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(10000),
      })
      if (!response.ok) throw Error("unavailable")
      const value: unknown = await response.json()
      setMqttProbe(parseMqttProbe(value))
    } catch {
      setMqttProbe({ state: "unverified", reason: "Diagnostic unavailable", checkedAt: null })
    } finally {
      setMqttBusy(false)
    }
  }

  return <Card>
    <CardHeader>
      <CardTitle><h2>{title}</h2></CardTitle>
      <CardAction><Badge variant="outline">Protected · read-only</Badge></CardAction>
      {service === "sshd" && <CardDescription>Separate system sshd service, not the dedicated A8 SSH listener. Its stopped state does not establish dedicated SSH availability.</CardDescription>}
    </CardHeader>
    <CardContent className="space-y-3 text-sm">
      {loading && <p role="status">Reading {title} diagnostics…</p>}
      {error && <p role="alert">{title} diagnostics unavailable. No service changes were made.</p>}
      {service === "mosquitto" && <section aria-label="MQTT protocol check"
          className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div className="space-y-1">
            <p className="text-sm font-medium">Local MQTT protocol · 127.0.0.1:1883</p>
            <p className="text-xs text-muted-foreground">
              {mqttProbe?.state === "ready" ? "MQTT CONNACK received; broker ready at last check" :
                mqttProbe?.state === "not-ready" ? "MQTT broker did not accept the connection" :
                mqttProbe?.state === "unverified" ? "Protocol check unavailable" :
                "Not checked"}
            </p>
            {mqttProbe && <p className="text-xs text-muted-foreground" role="status">
              {mqttProbe.reason}{mqttProbe.checkedAt && " · " + new Date(mqttProbe.checkedAt).toLocaleTimeString()}
            </p>}
          </div>
          <Button variant="outline" className={pageActionClass} disabled={mqttBusy} onClick={() => void checkMqtt()}>
            {mqttBusy ? "Checking…" : "Check MQTT"}
          </Button>
        </section>}
      {data && !loading && <>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><p className="text-xs text-muted-foreground">Runit</p><p>{data.runit.state} · {data.runit.uptimeSeconds === null ? "uptime unavailable" : data.runit.uptimeSeconds + "s"}</p></div>
          <div><p className="text-xs text-muted-foreground">Process</p><p>{data.process ? "PID " + data.process.pid + " · RSS " + (data.process.rssMiB === null ? "unavailable" : data.process.rssMiB + " MiB") : "Unverified"}</p></div>
          {service !== "mosquitto" && <div><p className="text-xs text-muted-foreground">Application health</p><p>Unverified · runit is not a health check</p></div>}
        </div>
        {data.runit.error && <p className="text-xs text-muted-foreground">Runit diagnostic: {data.runit.error}</p>}
        {data.process && <p className="text-xs text-muted-foreground">PID/start-ticks {data.process.startTicks} checked twice against runit; not ownership evidence.</p>}
        <div className="space-y-1 border-t pt-3">
          <h3 className="font-medium">Configuration summary · {data.config.state}</h3>
          <p className="text-xs text-muted-foreground">Fixed package configuration path only; another service-specific configuration may be in use. Missing this file does not mean the broker is stopped.</p>
          {data.config.error && <p className="text-xs text-muted-foreground">Config diagnostic: {data.config.error}</p>}
          {data.config.settings.map((item, index) => <p key={index}>{item.name}: {item.value}</p>)}
          {data.config.truncated && <p className="text-xs text-muted-foreground">Configuration summary truncated.</p>}
          {data.config.settings.length === 0 && <p className="text-xs text-muted-foreground">No allowlisted settings available.</p>}
        </div>
        <div className="space-y-1 border-t pt-3">
          <h3 className="font-medium">Sanitized service log events · {data.logs.state}</h3>
          <p className="text-xs text-muted-foreground">Only event categories and timestamps are shown; no raw log lines, IP addresses or credentials.</p>
          {data.logs.error && <p className="text-xs text-muted-foreground">Log diagnostic: {data.logs.error}</p>}
          {data.logs.events.length === 0 && <p className="text-xs text-muted-foreground">No readable recognized log events.</p>}
          {data.logs.events.map((event, index) => <p key={index}>{event.kind} · {event.timestamp ? new Date(event.timestamp).toLocaleString() : "time unavailable"}</p>)}
        </div>
        <p className="text-xs text-muted-foreground">Observed {new Date(data.observedAt).toLocaleString()}. Read-only service observation; this page does not grant start, stop, restart or configuration authority.</p>
      </>}
    </CardContent>
  </Card>
}

/** Each dedicated page queries only its own protected service. */
export function ProtectedServicePanel({ service, refreshToken = 0 }: {
  service: Service; refreshToken?: number
}) {
  const entry = PANELS.find(item => item.service === service)
  return entry ? <ServiceCard {...entry} refreshToken={refreshToken} /> : null
}

export function ProtectedServicePanels({ refreshToken = 0 }: { refreshToken?: number }) {
  return <>{PANELS.map(item => <ServiceCard key={item.service} {...item} refreshToken={refreshToken} />)}</>
}
