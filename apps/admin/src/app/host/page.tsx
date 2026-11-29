import * as React from "react"
import { Activity, Clock3, Cpu, HardDrive, Server } from "lucide-react"

import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { SummaryCard } from "@/app/termux/system-summary-card"
import { formatMemory } from "@/lib/format-memory"
import { formatUptime } from "@/lib/format-uptime"
import { parseHostSnapshot, type HostSnapshot } from "@/lib/host-snapshot-schema"
import { Badge } from "@/components/ui/badge"
import {
  Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle,
} from "@/components/ui/card"

const endpoint = "/api/v1/host/snapshot"
const unavailableMessage = "Termux snapshot unavailable. Previously observed data, if any, is retained."

async function requestHostSnapshot(signal?: AbortSignal): Promise<HostSnapshot> {
  const response = await fetch(endpoint, {
    method: "GET", credentials: "same-origin", cache: "no-store", signal,
  })
  if (!response.ok) throw new Error("Snapshot service returned an error")
  const data: unknown = await response.json()
  return parseHostSnapshot(data)
}

export default function HostOverview() {
  const [snapshot, setSnapshot] = React.useState<HostSnapshot | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  const [generation, setGeneration] = React.useState(0)
  const refresh = () => {
    setLoading(true)
    setGeneration(value => value + 1)
  }

  React.useEffect(() => {
    const controller = new AbortController()
    void requestHostSnapshot(AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
      .then(data => {
        if (controller.signal.aborted) return
        setSnapshot(data)
        setError(null)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(unavailableMessage)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [generation])

  const pending = loading && !snapshot && !error
  const runtime = snapshot?.runtime

  return (
    <StandardPageLayout title="Host inventory" onRefresh={refresh} refreshDisabled={loading}>
      <div data-testid="host-summary" aria-busy={pending} className="grid grid-cols-2 gap-4 md:gap-6 xl:grid-cols-4">
        <SummaryCard title="Node.js" icon={Cpu} loading={pending}
          value={runtime?.nodeVersion ?? null} detail={runtime?.architecture ?? " "} />
        <SummaryCard title="Device uptime" icon={Clock3} loading={pending}
          value={runtime ? formatUptime(runtime.systemUptimeSeconds) : null} detail="Since device boot" />
        <SummaryCard title="Available memory" icon={Activity} loading={pending}
          value={runtime ? formatMemory(runtime.freeMemoryMiB) : null}
          detail={runtime ? "of " + formatMemory(runtime.totalMemoryMiB) : " "} />
        <SummaryCard title="Termux storage free" icon={HardDrive} loading={pending}
          value={runtime?.storage ? formatMemory(runtime.storage.availableMiB) : null}
          detail={runtime?.storage ? "of " + formatMemory(runtime.storage.totalMiB) : " "} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle><h2 className="flex items-center gap-2"><Server className="size-4" />Observed services</h2></CardTitle>
          <CardAction>{snapshot && <Badge variant="outline">{snapshot.services.length} observed services</Badge>}</CardAction>
          <CardDescription>Read-only runit observations; a listed service is not proof of PocketHost ownership.</CardDescription>
        </CardHeader>
        <CardContent data-testid="host-services" aria-busy={pending}>
          {error && <p role="alert" className="text-destructive mb-3 text-sm">{error}</p>}
          {error && snapshot && <Badge variant="outline" className="mb-2">Last known sample</Badge>}
          <div className="divide-y">
            {snapshot ? snapshot.services.map(service => (
              <div key={service.id} className="flex min-h-12 items-center justify-between gap-4 py-2">
                <span className="font-medium text-sm">{service.label}</span>
                <Badge variant="secondary">{service.state}</Badge>
              </div>
            )) : pending ? Array.from({ length: 6 }, (_, i) => (
              <div key={i} aria-hidden="true" className="flex min-h-12 items-center justify-between gap-4 py-2">
                <span className="h-4 w-40 animate-pulse rounded bg-muted" />
                <span className="h-5 w-16 animate-pulse rounded bg-muted" />
              </div>
            )) : <p className="py-3 text-sm text-muted-foreground">No service inventory available.</p>}
            {snapshot && snapshot.services.length === 0 && (
              <p className="py-3 text-sm text-muted-foreground">No services discovered in this sample.</p>
            )}
          </div>
        </CardContent>
      </Card>
    </StandardPageLayout>
  )
}
