import * as React from "react"
import { ContentLoading } from "@/components/content-loading"
import { Skeleton } from "@/components/ui/skeleton"
import { useSearchParams } from "react-router-dom"
import { AgentApiPanel } from "@/app/termux/agent-panel"
import { WorkspaceSectionNavigation } from "@/components/workspace-navigation"
import { GitBranch, TerminalSquare } from "lucide-react"
import { StandardPageLayout, pageActionClass } from "@/components/layouts/standard-page-layout"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ControlPlanePanel } from "@/app/termux/control-plane-panel"
import { LocalAgentOperationsPanel } from "@/app/local-agent/operations-panel"
import { controlPlaneSchema, type ControlPlaneDiagnostic } from "@/lib/control-plane-schema"
import { localAgentLogSchema, type LocalAgentLogData } from "@/lib/local-agent-logs-schema"
import { formatAgentDuration, formatAgentExecutionDuration, formatAgentTime } from "@/lib/local-agent-time"

type View = "overview" | "tasks" | "console" | "control" | "diagnostics" | "api"
const views: { value: View; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "tasks", label: "Tasks & activity" },
  { value: "console", label: "Live console" },
  { value: "control", label: "Control" },
  { value: "api", label: "API" },
  { value: "diagnostics", label: "Diagnostics" },
]
const warnings: Record<string, string> = {
  "uncertain-execution": "Execution ended with uncertain effects; never replay automatically.",
  "execution-timeout": "A recent task exceeded its execution time budget.",
  "repeated-long-execution": "Three of the last five tasks exceeded five minutes.",
  "execution-regression": "Execution time increased compared with earlier samples.",
}

function Metric({ label, value, detail, embedded = false, pending = false }: { label: string; value: string; detail?: string; embedded?: boolean; pending?: boolean }) {
  if (embedded) return <div className="min-w-0 space-y-1">
    <p className="text-xs text-muted-foreground">{label}</p>
    <p className="break-words text-base font-medium">{value}</p>
    {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
  </div>
  return <Card className="min-w-0">
    <CardHeader><CardDescription>{label}</CardDescription><CardTitle className="min-h-[1lh] break-words" aria-busy={pending}>{pending ? <Skeleton aria-hidden="true" className="h-[1lh] w-40 max-w-full animate-none" /> : value}</CardTitle></CardHeader>
    {detail && <CardContent><p className="text-xs text-muted-foreground">{detail}</p></CardContent>}
  </Card>
}

export default function LocalAgentPage() {
  const [params, setParams] = useSearchParams()
  const view = views.find(item => item.value === params.get("tab"))?.value ?? "overview"
  const setView = (next: View) => {
    const query = new URLSearchParams(params)
    query.set("tab", next)
    setParams(query)
  }
  const apiView = view === "api"
  const [apiRefreshToken, setApiRefreshToken] = React.useState(0)
  const [refreshToken, setRefreshToken] = React.useState(0)
  const [live, setLive] = React.useState(true)
  const [advanced, setAdvanced] = React.useState(false)
  const [logs, setLogs] = React.useState<LocalAgentLogData | null>(null)
  const [logsLoading, setLogsLoading] = React.useState(true)
  const [plane, setPlane] = React.useState<ControlPlaneDiagnostic | null>(null)
  const [planeLoading, setPlaneLoading] = React.useState(true)
  const [planeError, setPlaneError] = React.useState(false)
  const [rawText, setRawText] = React.useState("")
  const [rawError, setRawError] = React.useState(false)
  const [rawLoading, setRawLoading] = React.useState(true)
  const [rawRetryToken, setRawRetryToken] = React.useState(0)
  const [followTail, setFollowTail] = React.useState(true)
  const [copyStatus, setCopyStatus] = React.useState("")
  const rawCursor = React.useRef<string | null>(null)
  // Manual reads remain available while periodic log updates are paused.
  const rawManualRead = React.useRef(false)
  const rawDecoder = React.useRef(new TextDecoder())
  const rawViewport = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (apiView) return
    const controller = new AbortController()
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) setPlaneLoading(true)
    })
    void fetch("/api/v1/termux-admin?mode=control-plane-diagnostics", {
      method: "GET", credentials: "same-origin", cache: "no-store",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
    }).then(async response => {
      if (!response.ok) throw Error("unavailable")
      return controlPlaneSchema.parse(await response.json() as unknown)
    }).then(data => {
      if (!controller.signal.aborted) { setPlane(data); setPlaneError(false) }
    }).catch(() => {
      if (!controller.signal.aborted) setPlaneError(true)
    }).finally(() => {
      if (!controller.signal.aborted) setPlaneLoading(false)
    })
    return () => controller.abort()
  }, [refreshToken, apiView])

  React.useEffect(() => {
    if (apiView) return
    let disposed = false
    let active: AbortController | null = null
    void Promise.resolve().then(() => {
      if (!disposed) setLogsLoading(true)
    })
    const readLogs = async () => {
      // Never accumulate overlapping network requests on a slow phone.
      if (active) return
      const controller = new AbortController()
      active = controller
      try {
        const response = await fetch("/api/v1/termux-admin?mode=local-agent-logs", {
          method: "GET", credentials: "same-origin", cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
        })
        if (!response.ok) throw Error("unavailable")
        const data = localAgentLogSchema.parse(await response.json() as unknown)
        if (!controller.signal.aborted) setLogs(data)
      } catch {
        // Timing aggregates are optional. Raw console has its own log transport.
      } finally {
        if (!controller.signal.aborted) setLogsLoading(false)
        active = null
      }
    }
    void readLogs()
    const timer = live ? window.setInterval(() => {
      // This updates browser-visible event summaries only, not the Agent itself.
      if (document.visibilityState === "visible") void readLogs()
    }, 5000) : null
    return () => {
      disposed = true
      if (timer !== null) window.clearInterval(timer)
      active?.abort()
    }
  }, [refreshToken, live, apiView])

  React.useEffect(() => {
    if (view !== "console") return
    if (!live && !rawManualRead.current) {
      // Pausing an active read aborts its request; don't leave Loading stuck.
      setRawLoading(false)
      return
    }
    rawManualRead.current = false
    let disposed = false
    let pending = false
    let request: AbortController | null = null
    const readRaw = async () => {
      if (pending || disposed) return
      pending = true
      setRawLoading(true)
      try {
        // Stage up to eight 256-KiB chunks (2 MiB) before committing.
        // A failed chunk must never consume the cursor or decoder state
        // for its unfinished batch. Earlier complete batches remain visible.
        let nextCursor = rawCursor.current
        let replace = nextCursor === null
        let chunks: Uint8Array[] = []
        // Catch up immediately in 256 KiB chunks, then follow appended bytes.
        for (let part = 0; part < 256 && !disposed; part++) {
          const controller = new AbortController()
          request = controller
          const previous = nextCursor
          const query = "/api/v1/termux-admin?mode=local-agent-raw-log" +
            (previous === null ? "" : "&cursor=" + encodeURIComponent(previous))
          const response = await fetch(query, {
            method: "GET", credentials: "same-origin", cache: "no-store",
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
          })
          if (!response.ok) throw Error("raw-log-unavailable")
          const cursor = response.headers.get("X-Agent-Log-Cursor")
          if (!cursor) throw Error("raw-log-cursor-missing")
          const reset = response.headers.get("X-Agent-Log-Reset") === "1"
          const more = response.headers.get("X-Agent-Log-More") === "1"
          const bytes = new Uint8Array(await response.arrayBuffer())
          if (disposed) return
          // "More" must advance. Preserve the last confirmed lines and report
          // a failed read instead of repeating an empty or duplicate chunk.
          if ((more && bytes.length === 0) ||
              (!reset && previous !== null && cursor === previous && bytes.length > 0))
            throw Error("raw-log-cursor-stalled")
          // A rotation invalidates earlier staged bytes in this same read.
          if (reset) {
            replace = true
            chunks = []
          }
          chunks.push(bytes)
          nextCursor = cursor
          // Never hold 256 complete responses in memory on the phone. Keep
          // decoding across committed batches so UTF-8 split at a boundary is
          // reproduced exactly when the next chunk arrives.
          if (!more || chunks.length === 8 || part === 255) {
            const decoder = replace ? new TextDecoder() : rawDecoder.current
            let text = ""
            for (const chunk of chunks) text += decoder.decode(chunk, { stream: true })
            rawDecoder.current = decoder
            rawCursor.current = nextCursor
            if (replace) setRawText(text)
            else if (text) setRawText(previousText => previousText + text)
            setRawError(false)
            chunks = []
            replace = false
            if (!more || part === 255) break
          }
        }
      } catch {
        if (!disposed) setRawError(true)
      } finally {
        pending = false
        request = null
        if (!disposed) setRawLoading(false)
      }
    }
    void readRaw()
    const timer = live ? window.setInterval(() => {
      if (document.visibilityState === "visible") void readRaw()
    }, 5000) : null
    return () => {
      disposed = true
      if (timer !== null) window.clearInterval(timer)
      request?.abort()
    }
  }, [view, live, refreshToken, rawRetryToken])

  React.useEffect(() => {
    if (view === "console" && followTail && rawViewport.current) {
      rawViewport.current.scrollTop = rawViewport.current.scrollHeight
    }
  }, [rawText, view, followTail])

  const copyRawLog = async () => {
    if (!rawText) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(rawText)
      } else {
        // Private LAN HTTP is not a secure context; keep copy usable there.
        const field = document.createElement("textarea")
        field.value = rawText
        field.style.position = "fixed"
        field.style.opacity = "0"
        document.body.appendChild(field)
        try {
          field.select()
          if (!document.execCommand("copy")) throw new Error("copy-not-supported")
        } finally {
          // A rejected browser copy must not leave a hidden log textarea behind.
          field.remove()
        }
      }
      setCopyStatus("Copied loaded log")
    } catch {
      setCopyStatus("Copy unavailable in this browser")
    }
  }

  const agent = plane?.localAgent
  const latency = logs?.latency
  const firstPlaneRead = planeLoading && !plane && !planeError
  const agentStatus = !plane ? "Not verified"
    : agent?.runit.state === "running" ? "Runit running"
    : agent?.runit.state === "stopped" ? "Runit stopped" : "Runit state unknown"
  const intake = agent?.intake === "stop-present" ? "STOP marker present"
    : agent?.intake === "stop-absent" ? "STOP marker absent" : "Unverified"
  const currentClaim = agent?.unspooledClaims
  // Manual Refresh/Retry still reads while periodic polling is paused.
  const logState = rawError ? "Read failed" : rawLoading ? "Reading" :
    !live ? "Paused" : null

  function refreshAgent() {
    if (apiView) { setApiRefreshToken(value => value + 1); return }
    rawManualRead.current = true
    rawCursor.current = null
    rawDecoder.current = new TextDecoder()
    // Keep confirmed lines if the next snapshot fails.
    setPlaneLoading(true)
    setPlaneError(false)
    setRefreshToken(value => value + 1)
  }

  return <StandardPageLayout title="Local Agent" onRefresh={refreshAgent} refreshPending={!apiView && (planeLoading || logsLoading)}>
      <WorkspaceSectionNavigation label="Local Agent sections" items={views} active={view}
        onChange={setView} idPrefix="agent-tab-" panelId="agent-section-panel" />


      {!apiView && <Card size="sm">
        <CardHeader>
          <CardTitle>Agent monitoring</CardTitle>
          <CardDescription><span>Read-only monitoring</span> · <span>{agentStatus}</span> · <span>{live ? "Log updates · 5s" : "Log updates paused"}</span></CardDescription>
          <CardAction><Button variant="outline" onClick={() => setLive(value => !value)}>{live ? "Pause log updates" : "Resume log updates"}</Button></CardAction>
        </CardHeader>
      </Card>}
      {view === "overview" && <section id="agent-section-panel" role="tabpanel" aria-labelledby="agent-tab-overview" className="space-y-4 md:space-y-6">
        {planeError && <p role="alert" className="rounded-md border p-3 text-sm text-muted-foreground">
          Status read failed. {plane ? "The previous local sample is shown below." : "No current status sample."}
        </p>}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Metric pending={firstPlaneRead} label="Agent service" value={agentStatus}
            detail={agent?.runit.uptimeSeconds != null
              ? "Uptime " + formatAgentDuration(agent.runit.uptimeSeconds) : "Uptime not available"} />
          <Metric pending={firstPlaneRead} label="Task intake" value={intake}
            detail="Marker status is not proof that Git intake is healthy" />
          <Metric pending={firstPlaneRead} label="Local results" value={agent?.spooled == null ? "Not verified" : String(agent.spooled)}
            detail={currentClaim == null ? "No claim comparison" : currentClaim + " claims without a local result"} />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Latest activity</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p>Last local task result: <strong>{agent?.lastResult ?? "Not verified"}</strong></p>
              <p>Result recorded: <strong>{formatAgentTime(agent?.lastResultAt)}</strong></p>
              <p>Current task: <span className="text-muted-foreground">Not reported by this API</span></p>
              <p>Latest execution: <strong>{latency?.state === "ok" ? formatAgentExecutionDuration(latency.latestSeconds) : logsLoading ? "Reading…" : "Not available"}</strong></p>
              <p className="text-xs text-muted-foreground">
                Results here come from the phone's local spool, not GitHub acknowledgments.
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>GitHub transport</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p className="flex items-center gap-2"><GitBranch className="size-4" aria-hidden="true" />
                <a className={buttonVariants({ variant: "link", className: "underline" })} href="https://github.com/MichalMatu/local-agent"
                  target="_blank" rel="noreferrer">MichalMatu/local-agent</a></p>
              <p>Task / result branch: <strong>agent-control</strong></p>
              <p>Agent source branch: <strong>main</strong></p>
              <p>Publication: <strong>Not checked by panel</strong></p>
              <p className="text-xs text-muted-foreground">
                Repository and branches are documented configuration; local results do not confirm GitHub delivery.
              </p>
            </CardContent>
          </Card>
        </div>
        <p className="text-xs text-muted-foreground">
          Control-plane status read {formatAgentTime(plane?.observedAt)}
          {planeLoading ? " · refreshing" : ""}. Service running does not guarantee successful task delivery.
        </p>
      </section>}

      {view === "tasks" && <section id="agent-section-panel" role="tabpanel" aria-labelledby="agent-tab-tasks" className="space-y-4 md:space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <Metric pending={firstPlaneRead} label="Local claims" value={agent?.claims == null ? "Unknown" : String(agent.claims)} />
          <Metric pending={firstPlaneRead} label="Local result files" value={agent?.spooled == null ? "Unknown" : String(agent.spooled)} />
          <Metric pending={firstPlaneRead} label="Claims without local result"
            value={currentClaim == null ? "Unknown" : String(currentClaim)}
            detail="May include ongoing or interrupted tasks" />
        </div>
        {(agent?.orphanSpools ?? 0) > 0 && <p role="alert" className="rounded-md border p-3 text-sm">
          Orphaned local results: {agent?.orphanSpools}. Investigate before any manual retry.
        </p>}
        <Card>
          <CardHeader><CardTitle>Task execution performance</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            {logsLoading && !logs ? <ContentLoading label="Reading task execution history" rows={3} /> : !latency || latency.state !== "ok" ? <p role="status" className="text-muted-foreground">
              Timing history is not available from the installed Agent. No performance conclusion is possible.
            </p> : <>
              <div className="grid gap-4 sm:grid-cols-3">
                <Metric embedded label="Median execution" value={formatAgentExecutionDuration(latency.medianSeconds)} />
                <Metric embedded label="95th percentile" value={formatAgentExecutionDuration(latency.p95Seconds)} />
                <Metric embedded label="Latest execution" value={formatAgentExecutionDuration(latency.latestSeconds)} />
              </div>
              <p className="text-xs text-muted-foreground">
                {latency.sampleCount} of 40 possible samples · last recorded {formatAgentTime(latency.observedAt)}
              </p>
              {latency.alerts.length > 0 && <div role="alert" className="space-y-2 rounded-md border p-3">
                <strong>Performance attention required</strong>
                <ul className="list-disc space-y-1 pl-5">
                  {latency.alerts.map(code => <li key={code}>{warnings[code]}</li>)}
                </ul>
              </div>}
              <h3 className="font-medium">Recent completions</h3>
              <ol className="max-h-56 divide-y overflow-auto rounded-md border px-3">
                {latency.recent.map((item, i) => <li key={i}
                  className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2">
                  <span className="font-medium">{item.status} · {formatAgentExecutionDuration(item.seconds)}</span>
                  <span className="text-xs text-muted-foreground">{formatAgentTime(item.at)}</span>
                </li>)}
              </ol>
            </>}
            <p className="text-xs text-muted-foreground">
              Durations cover task execution only; GitHub queue and result publication delays are not measured.
            </p>
          </CardContent>
        </Card>
      </section>}

      {view === "console" && <section id="agent-section-panel" role="tabpanel" aria-labelledby="agent-tab-console" className="space-y-4 md:space-y-6">
        <Card>
          <CardHeader className="max-sm:flex max-sm:flex-wrap max-sm:items-start max-sm:justify-between">
            <CardTitle className="flex min-w-0 flex-wrap items-center gap-2"><TerminalSquare className="size-4 shrink-0" aria-hidden="true" />
              Raw Agent log
              {logState && <span role="status" className="text-xs font-normal text-muted-foreground">{logState}</span>}
            </CardTitle>
            <CardAction className="flex flex-wrap items-center justify-end gap-2">
              <Button variant="outline" className={pageActionClass} disabled={!rawText}
                onClick={() => void copyRawLog()}>Copy loaded log</Button>
              <Button variant="outline" className={pageActionClass}
                onClick={() => {
                  setFollowTail(true)
                  if (rawViewport.current) rawViewport.current.scrollTop = rawViewport.current.scrollHeight
                }}>Jump to latest</Button>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {copyStatus && <p role="status" className="text-xs text-muted-foreground">{copyStatus}</p>}
            {rawError && <div className="flex flex-wrap items-center gap-3">
              <p role="alert" className="text-sm text-muted-foreground">
                Raw log read failed. {rawText ? "Last read is still shown." : "No log available."}
              </p>
              <Button variant="outline" disabled={rawLoading}
                onClick={() => {
                  rawManualRead.current = true
                  setRawError(false)
                  setRawRetryToken(value => value + 1)
                }}>Retry raw log</Button>
            </div>}
            <div ref={rawViewport} aria-label="Raw Agent console"
              onScroll={event => {
                const el = event.currentTarget
                setFollowTail(el.scrollHeight - el.scrollTop - el.clientHeight < 48)
              }}
              className="h-[min(65vh,38rem)] min-h-72 overflow-auto rounded-md border bg-neutral-950 p-3 text-neutral-200">
              <pre className="min-w-max whitespace-pre font-mono text-xs leading-relaxed">{rawText || (rawLoading ? "Reading svlogd/current..." : "No entries in the current log.")}</pre>
            </div>
          </CardContent>
        </Card>
      </section>}

      {view === "control" && <section id="agent-section-panel" role="tabpanel" aria-labelledby="agent-tab-control" className="space-y-4 md:space-y-6">
        <LocalAgentOperationsPanel scope="agent" refreshToken={refreshToken} />
      </section>}

      {apiView && <section id="agent-section-panel" role="tabpanel" aria-labelledby="agent-tab-api" className="space-y-4 md:space-y-6">
        <AgentApiPanel refreshToken={apiRefreshToken} />
      </section>}

      {view === "diagnostics" && <section id="agent-section-panel" role="tabpanel" aria-labelledby="agent-tab-diagnostics" className="space-y-4 md:space-y-6">
        <Card>
          <CardHeader><CardTitle>Advanced diagnostics & control boundaries</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="text-xs text-muted-foreground">Read-only ownership and revision evidence. Missing evidence does not mean a service is stopped.</p>
            <p>Local snapshot: {formatAgentTime(plane?.observedAt)}
              {planeError ? " · unable to refresh" : ""}</p>
            <Button variant="outline" onClick={() => setAdvanced(open => !open)}>
              {advanced ? "Hide technical details" : "Show technical details"}
            </Button>
            {advanced && <ControlPlanePanel embedded data={plane} loading={planeLoading} error={planeError} />}
          </CardContent>
        </Card>
      </section>}
  </StandardPageLayout>
}
