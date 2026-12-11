import { RefreshStatus } from "@/components/refresh-status"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { WorkspaceCard } from "@/components/project-workspace"
import { HostingLoading } from "@/components/hosting-loading"
import { formatBytes } from "@/lib/format-memory"
import { parseTrafficResult, type TrafficRange, type TrafficResult, type TrafficSummary } from "@/lib/traffic-analytics"

function formatLatency(value: number | null): string {
  if (value === null) return "Not measured"
  if (value > 0 && value < 0.01) return "<0.01 ms"
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 }) + " ms"
}

function HistoryChart({ summary, metric }: { summary: TrafficSummary; metric: "requests" | "bytes" }) {
  const hours = summary.range === "24h" ? 24 : 168
  const max = Math.max(1, ...summary.history.map(b => b[metric]))
  const label = metric === "requests" ? "HTTP requests per hour" : "Response payload per hour"
  return <figure className="min-w-0 space-y-1">
    <figcaption className="text-xs font-medium">{label}</figcaption>
    <svg role="img" aria-label={label} className="h-24 w-full rounded border bg-muted/20 text-primary"
      viewBox="0 0 336 80" preserveAspectRatio="none">
      <line x1="0" y1="79" x2="336" y2="79" stroke="currentColor" opacity=".25" />
      {summary.history.map(b => {
        const x = (b.at - summary.from) / 3600000 * 336 / hours
        const height = b[metric] / max * 76
        return <rect key={b.at} x={x} y={79 - height} width={336 / hours * .8}
          height={height} fill="currentColor">
          <title>{new Date(b.at).toLocaleString()} · {metric === "bytes" ? formatBytes(b.bytes) : b.requests}</title>
        </rect>
      })}
    </svg>
    <div className="flex justify-between gap-2 text-[10px] text-muted-foreground">
      <time>{new Date(summary.from).toLocaleString()}</time>
      <span>Peak {metric === "bytes" ? formatBytes(max === 1 && !summary.bytes ? 0 : max) : Math.max(0, ...summary.history.map(b => b.requests))}</span>
      <time>{new Date(summary.observedAt).toLocaleString()}</time>
    </div>
  </figure>
}

/** Dedicated tabs load on entry and master refresh; embedded disclosures remain explicit. No polling. */
export function TrafficPanel({ projectId, kind, standalone = false, refreshVersion = 0 }: { projectId: string; kind: "static" | "node" | "python"; standalone?: boolean; refreshVersion?: number }) {
  const [disclosed, setOpen] = useState(false)
  const open = standalone || disclosed
  const [range, setRange] = useState<TrafficRange>("24h")
  const [version, setVersion] = useState(0)
  const [loaded, setLoaded] = useState<{ key: string; scope: string; result: TrafficResult | null } | null>(null)
  const scope = kind + ":" + projectId + ":" + range
  const key = scope + ":" + version + ":" + refreshVersion
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    const api = kind === "static" ? "sites" : kind === "python" ? "python-projects" : "node-projects"
    void (async () => {
      try {
        const response = await fetch("/api/v1/" + api + "/" + encodeURIComponent(projectId) + "/traffic?range=" + range,
          { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]), cache: "no-store" })
        if (!response.ok) throw new Error("Traffic request failed")
        const result = parseTrafficResult(await response.json(), projectId, range)
        if (!controller.signal.aborted) setLoaded({ key, scope, result })
      } catch {
        if (!controller.signal.aborted) setLoaded({ key, scope, result: null })
      }
    })()
    return () => controller.abort()
  }, [key, scope, open, kind, projectId, range])
  const current = loaded?.key === key ? loaded : null
  const previous = loaded?.scope === scope ? loaded : null
  const data = current ? current.result : previous?.result
  const content = <>
    {open && <>
      <div className="flex flex-wrap gap-2">
        {(["24h", "7d"] as const).map(item => <Button key={item}
          variant={range === item ? "default" : "outline"} aria-pressed={range === item}
          onClick={() => setRange(item)}>{item}</Button>)}
        {!standalone && <Button size="sm" variant="outline" onClick={() => setVersion(v => v + 1)}>Refresh traffic</Button>}
      </div>
      <RefreshStatus pageRead={standalone} pending={!current}>
        {current && !data ? "Traffic data unavailable." :
          data?.state === "unavailable" ? "Traffic storage unavailable." :
          data?.state === "missing" ? (kind === "python" ? "No collector snapshot yet. Open the application using its LAN link to collect traffic." : "No collector snapshot yet. Existing applications begin collecting on their next normal start.") :
          !current ? (data ? "Previous snapshot; refreshing" : "Loading traffic…") : "Traffic snapshot checked."}
      </RefreshStatus>
      {!current && !previous && standalone && <HostingLoading panel rows={2} />}
      {data?.state === "available" && <>
        <dl className="grid gap-4 sm:grid-cols-3">
          {[
            ["HTTP requests", data.summary.requests.toLocaleString()],
            ["Response payload", formatBytes(data.summary.bytes)],
            ["RPS (60 s)", data.summary.rps === null ? "Not measured" : data.summary.rps.toFixed(2)],
            ["Mean latency", formatLatency(data.summary.latency.meanMs)],
            ["Max latency", formatLatency(data.summary.latency.maxMs)],
            ["Measured responses", data.summary.latency.samples.toLocaleString() + " / " + data.summary.requests.toLocaleString()],
          ].map(([label, value]) => <div key={label} className="min-w-0 space-y-1">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{value}</dd>
          </div>)}
        </dl>
        <p className="text-xs text-muted-foreground">
          {data.current ? (kind === "python" ? "Current LAN proxy snapshot at last read" : "Current process snapshot at last read") : "Historical snapshot; current process not verified"} · Saved {new Date(data.persistedAt).toLocaleString()}.
          {" "}Recent traffic may be delayed.
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <HistoryChart summary={data.summary} metric="requests" />
          <HistoryChart summary={data.summary} metric="bytes" />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div><h4 className="font-medium">HTTP status codes</h4>
            {data.summary.statuses.length === 0 && <p className="text-xs text-muted-foreground">No recorded responses</p>}
            <ul className="max-h-48 overflow-auto text-xs">{data.summary.statuses.map(([status, n]) =>
              <li key={status} className="flex justify-between border-b py-1"><span>{status}</span><span>{n}</span></li>)}</ul>
          </div>
          <div><h4 className="font-medium">Top paths</h4>
            {data.summary.topPaths.length === 0 && <p className="text-xs text-muted-foreground">No recorded paths</p>}
            <ul className="max-h-48 overflow-auto text-xs">{data.summary.topPaths.map(([route, n]) =>
              <li key={route} className="flex justify-between gap-2 border-b py-1"><span className="break-all">{route}</span><span>{n}</span></li>)}</ul>
            {data.summary.otherPaths > 0 && <p className="text-xs text-muted-foreground">{data.summary.otherPaths} requests not assigned to retained path counters; counts are lower bounds.</p>}
          </div>
        </div>
      </>}
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">About traffic measurements</summary>
        <p className="mt-2">Writes are batched. RPS is unavailable when the snapshot is older than 30 seconds. Up to 7 days of hourly history; blank hours have no recorded responses. Payload excludes HTTP headers. Node readiness probes excluded; Static health and preview requests included. Query strings are not stored. Latency is measured server-side for completed responses, not browser round-trip time. Unmeasured responses are excluded from latency statistics.{kind === "python" && " Python measures completed responses through the LAN proxy only, after runtime admission; direct loopback requests are excluded."}</p>
      </details>
    </>}
  </>
  if (standalone) return <WorkspaceCard title="Traffic Analytics"
    description="Completed HTTP responses for this project"
    >
    {content}
  </WorkspaceCard>
  return <section className="space-y-3 rounded-lg border p-4 text-sm" aria-label="Traffic Analytics">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h3 className="font-semibold">Traffic Analytics</h3>
        <p className="text-xs text-muted-foreground">Completed HTTP responses for this project</p></div>
      <Button size="sm" variant="outline" aria-expanded={open} onClick={() => {
        if (!open) setVersion(v => v + 1)
        setOpen(v => !v)
      }}>{open ? "Hide traffic" : "Show traffic"}</Button>
    </div>
    {content}
  </section>
}
