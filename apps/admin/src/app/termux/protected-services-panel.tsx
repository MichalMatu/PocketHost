import * as React from "react"
import { ContentLoading } from "@/components/content-loading"
import { RefreshStatus } from "@/components/refresh-status"
import { Button } from "@/components/ui/button"
import { action } from "./admin-actions-api"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { DiagnosticSection } from "./diagnostic-section"
import { MqttExplorerPanel } from "./mqtt-explorer-panel"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { protectedServiceSchema, type ProtectedServiceDiagnostic } from "@/lib/protected-service-schema"

type Service = ProtectedServiceDiagnostic["service"]
type MqttControl = { verified: boolean; state: "running" | "stopped" | "unknown"; autostart: boolean | null }
function parseMqttControl(value: unknown): MqttControl | null {
  if (!value || typeof value !== "object") return null
  const v = value as Record<string, unknown>
  if (v.verified !== true || (v.state !== "running" && v.state !== "stopped") || typeof v.autostart !== "boolean") return null
  return { verified: true, state: v.state, autostart: v.autostart }
}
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

function ServiceCard({ service, title, mode, refreshToken, explorer = false }: {
  service: Service; title: string; mode: string; refreshToken: number; explorer?: boolean
}) {
  const [data, setData] = React.useState<ProtectedServiceDiagnostic | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState(false)
  const [mqttProbe, setMqttProbe] = React.useState<MqttProbe | null>(null)
  const [mqttBusy, setMqttBusy] = React.useState(service === "mosquitto")
  const [control, setControl] = React.useState<MqttControl | null>(null)
  const [operationBusy, setOperationBusy] = React.useState(false)
  const operationLock = React.useRef(false)
  const [operationError, setOperationError] = React.useState(false)
  const [revision, setRevision] = React.useState(0)
  const perform = async (name: "start" | "stop" | "restart" | "enable" | "disable") => {
    if (service !== "mosquitto" || !control || loading || mqttBusy || operationLock.current) return
    operationLock.current = true
    setOperationBusy(true)
    setOperationError(false)
    try {
      const receipt = parseMqttControl(await action<unknown>({ action: "mqtt-lifecycle", name }))
      if (!receipt || (name === "enable" || name === "disable" ? receipt.autostart !== (name === "enable") : receipt.state !== (name === "stop" ? "stopped" : "running")))
        throw Error("unverified MQTT result")
    } catch { setOperationError(true) }
    finally { setLoading(true); setMqttBusy(true); setRevision(value => value + 1); setOperationBusy(false); operationLock.current = false }
  }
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
      const raw = await response.json() as Record<string, unknown>
      if (service === "mosquitto") {
        const { mqttLifecycle, ...diagnostic } = raw
        return { value: protectedServiceSchema.parse(diagnostic), control: parseMqttControl(mqttLifecycle) }
      }
      return { value: protectedServiceSchema.parse(raw), control: null }
    }).then(({ value, control }) => {
      if (value.service !== service) throw Error("service-mismatch")
      if (!controller.signal.aborted) { setData(value); setControl(control); setLoading(false); setError(false) }
    }).catch(() => {
      if (!controller.signal.aborted) { setData(null); setControl(null); setLoading(false); setError(true) }
    })
    return () => controller.abort()
  }, [service, mode, refreshToken, revision])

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
  }, [service, refreshToken, revision])

  const controlsDisabled = loading || mqttBusy || operationBusy || error
  if (service === "mosquitto") return <div className="min-w-0 space-y-3">
    <Card size="sm" className="min-w-0 gap-2">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <CardTitle><h2>{title}</h2></CardTitle>
          <RefreshStatus className="items-center" pageRead pending={loading || mqttBusy || operationBusy}>
            {operationError ? "MQTT operation unconfirmed. Verify state before another action." : error ? `${title} diagnostics unavailable.` :
              data ? (control ? (control.state === "running" ? "Running" : "Stopped") : "Service identity unverified · read-only") : <span className="sr-only">Reading MQTT diagnostics…</span>}
          </RefreshStatus>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {control && <>
            {control.state === "stopped" && <Button disabled={controlsDisabled} onClick={() => void perform("start")}>Start</Button>}
            {control.state === "running" && <>
              <Button variant="outline" disabled={controlsDisabled} onClick={() => void perform("stop")}>Stop</Button>
              <Button variant="outline" disabled={controlsDisabled} onClick={() => void perform("restart")}>Restart</Button>
            </>}
            <Button variant="outline" disabled={controlsDisabled} onClick={() => void perform(control.autostart ? "disable" : "enable")}>{control.autostart ? "Disable autostart" : "Enable autostart"}</Button>
          </>}
          {data && <Dialog>
            <DialogTrigger render={<Button variant="outline" />}>Diagnostics</DialogTrigger>
            <DialogContent className="sm:max-w-lg">
              <DialogHeader>
                <DialogTitle>Configuration &amp; logs</DialogTitle>
                <DialogDescription>Package settings and recent service events.</DialogDescription>
              </DialogHeader>
              <div role="region" aria-label="Broker diagnostics" tabIndex={0} className="max-h-80 space-y-3 overflow-y-auto text-sm">
                <section className="space-y-1">
                  <h3 className="font-medium">Configuration</h3>
                  {data.config.settings.map((item, index) => <p className="break-all" key={index}>{item.name}: {item.value}</p>)}
                  {data.config.error === "not-found" ? <p className="text-muted-foreground">No package configuration file found.</p> :
                    data.config.error ? <p className="text-muted-foreground">Configuration could not be read.</p> :
                      data.config.settings.length === 0 ? <p className="text-muted-foreground">No explicit listener settings.</p> : null}
                  {data.config.truncated && <p className="text-muted-foreground">Configuration summary truncated.</p>}
                </section>
                <section className="space-y-1 border-t pt-2">
                  <h3 className="font-medium">Log events</h3>
                  {data.logs.error ? <p className="text-muted-foreground">No log source available.</p> :
                    data.logs.events.length === 0 ? <p className="text-muted-foreground">No recent events.</p> : null}
                  {data.logs.events.map((event, index) => <p key={index} className="break-all">{event.kind} · {event.timestamp ? new Date(event.timestamp).toLocaleString() : "time unavailable"}</p>)}
                </section>
              </div>
            </DialogContent>
          </Dialog>}
        </div>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {!data && loading && <ContentLoading rows={2} />}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <span className="flex flex-wrap items-baseline gap-2"><span className="text-xs text-muted-foreground">Loopback</span><span className="tabular-nums">127.0.0.1:1883</span></span>
          <div className="flex flex-wrap items-baseline gap-2" aria-label="MQTT protocol check">
            <span className="text-xs text-muted-foreground">Protocol</span>
            <span role="status" aria-busy={mqttBusy}>{mqttBusy && !mqttProbe ? "Checking…" : mqttProbe?.state === "ready"
              ? "Ready · CONNACK" : mqttProbe?.state === "not-ready"
                ? control?.state === "stopped" && mqttProbe.reason === "connect-refused" ? "Offline" : "Not ready" : "Protocol check unavailable"}</span>
          </div>
          {data?.process && <span className="flex flex-wrap items-baseline gap-2"><span className="text-xs text-muted-foreground">Process</span><span>PID {data.process.pid}{data.process.rssMiB !== null && " · " + data.process.rssMiB + " MiB"}</span></span>}
          {data && !control && <span>Runit: {data.runit.state}</span>}
        </div>
        {data?.runit.error && <p className="text-xs text-muted-foreground">Runit diagnostic: {data.runit.error}</p>}
      </CardContent>
    </Card>
    {explorer && <MqttExplorerPanel available={control?.state === "running" && !error && !loading && !operationBusy && !mqttBusy} />}
  </div>

  return <Card>
    <CardHeader>
      <CardTitle><h2>{title}</h2></CardTitle>
      <CardAction><Badge variant="outline">Protected · read-only</Badge></CardAction>
      <CardDescription>System sshd is separate from the dedicated SSH listener.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-3 text-sm">
      <RefreshStatus pageRead pending={loading}>
        {error ? `${title} diagnostics unavailable.` :
          data ? `Observed ${new Date(data.observedAt).toLocaleString()} · read-only` : loading ? <span className="sr-only">Reading {title} diagnostics…</span> : null}
      </RefreshStatus>
      {(data || loading) && <div className="grid gap-3 sm:grid-cols-3">
        {!data && loading && <>
          <ContentLoading />
          <ContentLoading />
          <ContentLoading />
        </>}
        {data && <>
          <div><p className="text-xs text-muted-foreground">Runit</p><p>{data.runit.state}{data.runit.uptimeSeconds !== null && " · " + data.runit.uptimeSeconds + "s"}</p></div>
          <div><p className="text-xs text-muted-foreground">Process</p><p>{data.process ? "PID " + data.process.pid + " · RSS " + (data.process.rssMiB === null ? "unavailable" : data.process.rssMiB + " MiB") : "Unverified"}</p></div>
          <div><p className="text-xs text-muted-foreground">Application health</p><p>Unverified · runit is not a health check</p></div>
        </>}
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
export function ProtectedServicePanel({ service, refreshToken = 0, explorer = false }: {
  service: Service; refreshToken?: number; explorer?: boolean
}) {
  const entry = PANELS.find(item => item.service === service)
  return entry ? <ServiceCard key={entry.service} {...entry} refreshToken={refreshToken} explorer={explorer} /> : null
}

export function ProtectedServicePanels({ refreshToken = 0 }: { refreshToken?: number }) {
  return <>{PANELS.map(item => <ServiceCard key={item.service} {...item} refreshToken={refreshToken} />)}</>
}
