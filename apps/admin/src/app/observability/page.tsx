import * as React from "react"
import { Activity, ChevronDown, ChevronRight, Info } from "lucide-react"
import { StandardPageLayout, pageActionClass } from "@/components/layouts/standard-page-layout"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { parseObservabilitySnapshot, type ObservabilitySnapshot } from "@/lib/observability-schema"
import { formatMemory } from "@/lib/format-memory"
import { formatUptime } from "@/lib/format-uptime"

const endpoint = "/api/v1/observability?scope=monitoring"
const unavailable = "Termux diagnostic snapshot unavailable. Existing services have not been changed."
type Process = ObservabilitySnapshot["processes"]["processes"][number]
type ProcessOrder = "name" | "ram" | "pid" | "cpu" | "uptime"
type SourceState = "ok" | "stale" | "unavailable" | "permission-denied"

async function loadSnapshot(signal?: AbortSignal): Promise<ObservabilitySnapshot> {
  const boundedSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(10_000)])
    : AbortSignal.timeout(10_000)
  const response = await fetch(endpoint, {
    method: "GET", cache: "no-store", credentials: "same-origin", signal: boundedSignal,
  })
  if (!response.ok) throw new Error("Observability endpoint unavailable")
  const payload: unknown = await response.json()
  return parseObservabilitySnapshot(payload)
}

function seenAt(value: string) {
  const date = new Date(value)
  return Number.isFinite(date.getTime())
    ? date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    : "Time unavailable"
}

function statusLabel(state: SourceState) {
  switch (state) {
    case "ok": return "Available"
    case "stale": return "Stale"
    case "permission-denied": return "Restricted"
    default: return "Unavailable"
  }
}

function ownershipLabel(ownership: Process["ownership"]) {
  if (ownership === "unverified") return "Ownership unknown"
  if (ownership === "self") return "PocketHost panel"
  return ownership
}

function processLabel(process: Process) {
  return process.ownership === "self" ? "PocketHost panel" : process.name ?? "Unknown process"
}

function AccessInfoDialog({ snapshot }: { snapshot: ObservabilitySnapshot }) {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" className={pageActionClass} />}>
        <Info className="size-4" /> Source access
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Scope of Termux diagnostics</DialogTitle>
          <DialogDescription>Why a reading may be unavailable here but present on the Dashboard</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <p>The Termux process list is a partial view of Android /proc. A process name does not establish its service, and unknown ownership is not proof of an external or managed process. PID and start ticks identify observations, not control permission.</p>
          <p>CPU is measured over a short interval on each Refresh; 100% means one logical CPU, so multithreaded processes may exceed 100%. Uptime is elapsed time since kernel start ticks. Both require a verified clock; unavailable readings are not zero. Raw lifetime ticks remain in process details.</p>
          <p>Android-wide CPU and network measurements on the Dashboard use a separate, authorized Companion source. Termux may not have permission to read the corresponding kernel files.</p>
          <p>Battery and network measurements belong to Dashboard; package inventory belongs to Packages & Software and is not requested by Monitoring.</p>
          <div className="space-y-2 border-t pt-3">
            <p className="font-medium">Process source: {statusLabel(snapshot.processes.state)}</p>
            <p className="text-muted-foreground text-xs">Checked {seenAt(snapshot.processes.observedAt)} · partial inventory{snapshot.processes.truncated ? " · truncated" : ""}</p>
          </div>
          <p className="text-muted-foreground">This page samples on request. No process, package, service or permission is changed.</p>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function PendingPanel() {
  return <Card aria-busy="true">
    <CardHeader><CardTitle>Process diagnostics</CardTitle></CardHeader>
    <CardContent className="space-y-3" aria-label="Loading">
      <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
      <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
    </CardContent>
  </Card>
}

function sortProcesses(processes: Process[], order: ProcessOrder, descending: boolean) {
  return [...processes].sort((a, b) => {
    const metric = (process: Process) => order === "ram" ? process.rssMiB :
      order === "cpu" ? process.cpuPercent ?? null : order === "uptime" ? process.uptimeSeconds ?? null : null
    if (order === "ram" || order === "cpu" || order === "uptime") {
      const first = metric(a), second = metric(b)
      if (first === null || second === null)
        return first === second ? a.pid - b.pid : first === null ? 1 : -1
      return (descending ? second - first : first - second) || a.pid - b.pid
    }
    const value = order === "name" ? processLabel(a).localeCompare(processLabel(b)) : a.pid - b.pid
    return (descending ? -value : value) || a.pid - b.pid
  })
}

export default function ObservabilityPage() {
  const [snapshot, setSnapshot] = React.useState<ObservabilitySnapshot | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [query, setQuery] = React.useState("")
  const [order, setOrder] = React.useState<ProcessOrder>("ram")
  const [descending, setDescending] = React.useState(true)
  const [expandedProcess, setExpandedProcess] = React.useState<string | null>(null)

  const [generation, setGeneration] = React.useState(0)
  const refresh = () => {
    setLoading(true)
    setGeneration(value => value + 1)
  }

  React.useEffect(() => {
    const controller = new AbortController()
    void loadSnapshot(controller.signal)
      .then(data => {
        if (!controller.signal.aborted) { setSnapshot(data); setError(null) }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(unavailable)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [generation])

  function sortBy(column: ProcessOrder) {
    setDescending(current => column === order ? !current : column === "ram" || column === "cpu" || column === "uptime")
    setOrder(column)
  }

  const processList = snapshot?.processes.processes ?? []
  const filteredProcesses = sortProcesses(processList.filter(process => (
    String(process.pid).includes(query.trim()) ||
    String(process.ppid).includes(query.trim()) ||
    (process.name ?? "").toLowerCase().includes(query.trim().toLowerCase()) ||
    processLabel(process).toLowerCase().includes(query.trim().toLowerCase()) ||
    ownershipLabel(process.ownership).toLowerCase().includes(query.trim().toLowerCase())
  )), order, descending)
  const processesOk = snapshot?.processes.state === "ok"

  return (
    <StandardPageLayout title="Monitoring" onRefresh={refresh} refreshDisabled={loading}>
      {!snapshot && (loading ? <PendingPanel /> : <Card>
        <CardHeader><CardTitle>Process diagnostics</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
          <p className="text-muted-foreground text-sm">No diagnostic snapshot available.</p>
        </CardContent>
      </Card>)}
      {snapshot && (
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle><h2 className="flex items-center gap-2"><Activity className="size-4" />Process diagnostics</h2></CardTitle>
              <CardAction><AccessInfoDialog snapshot={snapshot} /></CardAction>
            </CardHeader>
            <CardContent className="space-y-4">
              {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" aria-label="Process inventory status">
                <Badge variant="outline">Termux · read-only</Badge>
                <span className="tabular-nums">Checked {seenAt(snapshot.processes.observedAt)}</span>
                {error && <Badge variant="outline">Last known snapshot</Badge>}
                <span className="tabular-nums">{processesOk ? processList.length + " visible processes" : "Process list unavailable"}</span>
                {!processesOk && <Badge variant="outline">{statusLabel(snapshot.processes.state)}</Badge>}
                {snapshot.processes.truncated && <span>Inventory truncated at 96 entries</span>}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Input aria-label="Filter processes" placeholder="Search process or PID…" value={query} onChange={event => setQuery(event.target.value)} className="w-full sm:max-w-64" />
                <span className="text-muted-foreground text-xs tabular-nums">{filteredProcesses.length} of {processList.length} visible</span>
              </div>
              {processesOk && processList.length > 0 ? (
                <div className="relative max-h-[65vh] min-h-48 overflow-auto rounded-lg border">
                  <table className="w-full text-left text-sm" aria-label="Termux-visible process details">
                    <thead className="sticky top-0 z-10 bg-background text-muted-foreground">
                      <tr className="border-b">
                        {([
                          { key: "name", label: "Process", className: "" },
                          { key: "pid", label: "PID", className: "hidden md:table-cell" },
                          { key: "cpu", label: "CPU", className: "text-right" },
                          { key: "ram", label: "RAM", className: "text-right" },
                          { key: "uptime", label: "Uptime", className: "hidden sm:table-cell text-right" },
                        ] as const).map(column => (
                          <th key={column.key} scope="col" className={column.className}
                            aria-sort={order === column.key ? descending ? "descending" : "ascending" : "none"}>
                            <button type="button" aria-label={"Sort by " + column.label} onClick={() => sortBy(column.key)}
                              className={"flex w-full items-center gap-1 p-3 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-[-2px] " +
                                (["ram", "cpu", "uptime"].includes(column.key) ? "justify-end text-right" : "justify-start text-left")}>
                              <span>{column.label}</span>
                              {order === column.key && <span aria-hidden="true">{descending ? "↓" : "↑"}</span>}
                            </button>
                          </th>
                        ))}
                        <th scope="col" className="px-2 py-3 text-right md:p-3">Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredProcesses.map(process => {
                        const identity = process.pid + ":" + process.startTicks
                        const expanded = expandedProcess === identity
                        return <React.Fragment key={identity}>
                          <tr className="border-b border-border/50">
                            <td className="min-w-0 px-2 py-3 font-medium md:p-3">
                              <span className="break-all">{processLabel(process)}</span>
                              <span className="mt-1 block text-muted-foreground md:hidden">PID {process.pid}</span>
                            </td>
                            <td className="hidden p-3 tabular-nums md:table-cell">{process.pid}</td>
                            <td className="px-2 py-3 text-right tabular-nums md:p-3" title="Sampled CPU; 100% = one logical CPU">{process.cpuPercent == null ? "—" : process.cpuPercent.toFixed(1) + "%"}</td>
                            <td className="px-2 py-3 text-right tabular-nums md:p-3">{process.rssMiB === null ? "Unavailable" : formatMemory(process.rssMiB)}</td>
                            <td className="hidden p-3 text-right tabular-nums sm:table-cell">{process.uptimeSeconds == null ? "—" : formatUptime(process.uptimeSeconds)}</td>
                            <td className="px-2 py-3 text-right md:p-3">
                              <Button variant="ghost" className={pageActionClass + " max-md:min-w-10"} aria-label={`Process details for PID ${process.pid}`}
                                aria-expanded={expanded} onClick={() => setExpandedProcess(expanded ? null : identity)}>
                                {expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                                <span className="hidden sm:inline">{expanded ? "Hide" : "Details"}</span>
                              </Button>
                            </td>
                          </tr>
                          {expanded && <tr className="border-b border-border/50 bg-muted/30">
                            <td colSpan={6} className="p-3">
                              <dl className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                                <div><dt className="text-muted-foreground">Uptime</dt><dd>{formatUptime(process.uptimeSeconds)}</dd></div>
                                <div><dt className="text-muted-foreground">Parent PID</dt><dd className="font-mono tabular-nums">{process.ppid}</dd></div>
                                <div><dt className="text-muted-foreground">CPU ticks (lifetime total)</dt><dd className="font-mono tabular-nums">{process.cpuTicks.toLocaleString()}</dd></div>
                                <div><dt className="text-muted-foreground">Start ticks</dt><dd className="font-mono tabular-nums">{process.startTicks}</dd></div>
                                <div><dt className="text-muted-foreground">Observed name</dt><dd>{process.name ?? "Unavailable"}</dd></div>
                                <div><dt className="text-muted-foreground">Ownership</dt><dd>{ownershipLabel(process.ownership)}</dd></div>
                              </dl>
                              <p className="mt-3 text-muted-foreground">Raw ticks are lifetime totals · service affiliation is not inferred from process names.</p>
                            </td>
                          </tr>}
                        </React.Fragment>
                      })}
                    </tbody>
                  </table>
                  {filteredProcesses.length === 0 && <p className="p-3 text-sm text-muted-foreground">No processes match this filter.</p>}
                </div>
              ) : <p className="text-muted-foreground text-sm">
                {processesOk ? "No visible process entries in this sample." : "Termux process inventory is unavailable or restricted; no zero-process assumption."}
              </p>}
            </CardContent>
          </Card>
      )}
    </StandardPageLayout>
  )
}
