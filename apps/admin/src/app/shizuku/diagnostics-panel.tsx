import { RefreshStatus } from "@/components/refresh-status"
import * as React from "react"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { parseShizukuStatus, parseShizukuApps, parseShizukuSystem, type ShizukuStatus } from "@/lib/shizuku-schema"

type Probe = { latencyMs: number | null; message: string; observedAt?: string }
const endpoints = [
  { name: "Connection & CPU", url: "/api/v1/shizuku/status", parse: parseShizukuStatus, timeout: 8000 },
  { name: "Applications", url: "/api/v1/shizuku/apps", parse: parseShizukuApps, timeout: 25000 },
  { name: "Android system", url: "/api/v1/shizuku/system", parse: parseShizukuSystem, timeout: 15000 },
] as const

function localSample(value: string | undefined) {
  if (!value) return "Unavailable"
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : "Unavailable"
}

export function ShizukuDiagnosticsPanel({ refreshVersion = 0 }: { refreshVersion?: number }) {
  const [status, setStatus] = React.useState<ShizukuStatus | null>(null)
  const [probes, setProbes] = React.useState<Record<string, Probe>>({})
  const [loading, setLoading] = React.useState(true)
  const [refresh, setRefresh] = React.useState(0)
  React.useEffect(() => {
    const controller = new AbortController()
    const investigate = async () => {
      setLoading(true)
      const result: Record<string, Probe> = {}
      const probe = async (endpoint: typeof endpoints[number]) => {
        const started = performance.now()
        try {
          const response = await fetch(endpoint.url, {
            method: "GET", cache: "no-store", credentials: "same-origin",
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(endpoint.timeout)]),
          })
          if (!response.ok) throw new Error("HTTP " + response.status)
          const raw: unknown = await response.json()
          const parsed = endpoint.parse(raw as never)
          if (controller.signal.aborted) return
          result[endpoint.name] = {
            latencyMs: Math.round(performance.now() - started),
            message: "Available",
            observedAt: parsed.observedAt,
          }
          return parsed
        } catch (error) {
          if (!controller.signal.aborted) {
            result[endpoint.name] = {
              latencyMs: null, message: error instanceof Error ? error.message : "Unavailable",
            }
          }
        }
      }
      const observedStatus = await probe(endpoints[0]) as ShizukuStatus | undefined
      if (controller.signal.aborted) return
      if (observedStatus && (!observedStatus.connected || !observedStatus.authorized)) {
        const message = observedStatus.connected ? "Authorization required" : "Companion not connected"
        for (const endpoint of endpoints.slice(1)) result[endpoint.name] = { latencyMs: null, message }
      } else {
        await Promise.all(endpoints.slice(1).map(probe))
      }
      if (!controller.signal.aborted) {
        setStatus(observedStatus ?? null)
        setProbes(result)
        setLoading(false)
      }
    }
    void investigate()
    return () => controller.abort()
  }, [refresh, refreshVersion])
  const connection = !status
    ? probes["Connection & CPU"] ? "Bridge API unavailable" : "Not checked"
    : !status.connected ? "Companion disconnected"
    : !status.authorized ? "Authorization required" : "Connected and authorized"

  return <Card>
    <CardHeader>
      <CardTitle>Shizuku connection diagnostics</CardTitle>
      <CardDescription>
        Read-only connection and API checks.
      </CardDescription>
      <CardAction>
        <Button variant="outline" disabled={loading} aria-busy={loading}
          onClick={() => setRefresh(current => current + 1)}>
          Run diagnostics
        </Button>
      </CardAction>
    </CardHeader>
    <CardContent className="space-y-6">
      <section aria-labelledby="shizuku-connection-heading" className="space-y-3">
        <RefreshStatus pageRead pending={loading}>
          {status?.connected ? "Last reported connection." : "Installation unverified."}
        </RefreshStatus>
        <h3 id="shizuku-connection-heading" className="text-sm font-semibold">Connection status</h3>
        <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[
            ["Connection", connection],
            ["Shizuku mode", status?.mode?.toUpperCase() ?? "Unknown"],
            ["Android UID", status?.uid == null ? "Not reported" : String(status.uid)],
            ["Last verified sample", localSample(status?.connected ? status.observedAt : undefined)],
            ["Data source", status?.source ?? "Unavailable"],
          ].map(([label, value]) => <div key={label} className="min-w-0 space-y-1 rounded-md border p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="break-words text-sm font-medium">{value}</dd>
          </div>)}
        </dl>
        <p className="text-xs text-muted-foreground">
          ADB / UID 2000 indicates Android shell permissions, not root access.
        </p>
      </section>

      <section aria-labelledby="shizuku-api-heading" className="space-y-3 border-t pt-4">
        <div className="space-y-1">
          <h3 id="shizuku-api-heading" className="text-sm font-semibold">API checks</h3>
          <p className="text-xs text-muted-foreground">
            Three independent read-only requests. Times indicate API response latency, not network or CPU performance.
          </p>
        </div>
        <div className="divide-y rounded-md border">
          {endpoints.map(endpoint => {
            const observation = probes[endpoint.name]
            return <div key={endpoint.name} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-3 text-sm">
              <span className="font-medium">{endpoint.name}</span>
              <span role="status" className="break-words text-xs text-muted-foreground">
                {observation ? observation.message +
                  (observation.latencyMs == null ? "" : " · " + observation.latencyMs + " ms") :
                  loading ? "Checking…" : "Not checked"}
              </span>
            </div>
          })}
        </div>
      </section>

      <section className="space-y-3 border-t pt-4" aria-labelledby="shizuku-capabilities-heading">
        <div className="space-y-1">
          <h3 id="shizuku-capabilities-heading" className="text-sm font-semibold">
            Native capabilities ({status?.capabilities?.length ?? 0})
          </h3>
          <p className="text-xs text-muted-foreground">
            Features reported by the connected Android Companion.
          </p>
        </div>
        {status?.capabilities?.length ? <ul className="divide-y rounded-md border px-3">
          {status.capabilities.map(capability => <li key={capability.id}
            className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{capability.title}</p>
              <p className="text-xs text-muted-foreground">{capability.description}</p>
            </div>
            <span className="text-xs text-muted-foreground">
              {capability.available ? "Available" : "Unavailable"}
            </span>
          </li>)}
        </ul> : <p className="rounded-md border p-3 text-sm text-muted-foreground">
          No authorized capability report.
        </p>}
      </section>
    </CardContent>
  </Card>
}
