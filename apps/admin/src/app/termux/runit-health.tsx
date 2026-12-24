import * as React from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useActionConfirmation } from "@/components/action-confirmation"
import {
  needsAttention,
  type VerifiedService, type RecoveryReview, type RunitHealth,
  type HealthOverview, type HttpReadinessResult,
} from "./runit-health-contract"
import { createRunitHealthObservations } from "./runit-health-observations"
import { createRunitHealthRecovery } from "./runit-health-recovery"
import { RunitInspectionHistory } from "./runit-inspection-history"
import { appendWorkerInspection, type WorkerInspectionHistory } from "./runit-inspection-samples"

export function useRunitHealth(services: VerifiedService[] | null, lifecycleBusy = false) {
  const [healthBusy, setBusy] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [readback, setReadback] = React.useState<RunitHealth | null>(null)
  const [recovery, setRecovery] = React.useState<RecoveryReview | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)
  const [overview, setOverview] = React.useState<HealthOverview | null>(null)
  const [httpPort, setHttpPort] = React.useState("")
  const [httpPath, setHttpPath] = React.useState("/health")
  const [httpResult, setHttpResult] = React.useState<HttpReadinessResult | null>(null)
  const [history, setHistory] = React.useState<WorkerInspectionHistory | null>(null)
  const historyEpoch = React.useRef(0)
  const clearHistory = React.useCallback(() => {
    historyEpoch.current += 1
    setHistory(null)
  }, [])
  const beginInspection = () => {
    const epoch = historyEpoch.current
    return (result: RunitHealth, elapsedMs: number) => {
      if (epoch === historyEpoch.current)
        setHistory(previous => appendWorkerInspection(previous, result, elapsedMs))
    }
  }


  const busy = lifecycleBusy ? "__lifecycle__" : healthBusy
  const reset = React.useCallback((preserveFeedback = false) => {
    clearHistory()
    setOverview(null)
    setHttpResult(null)
    setReadback(null)
    setRecovery(null)
    setHttpPort("")
    setHttpPath("/health")
    if (!preserveFeedback) {
      setNotice(null)
      setError(null)
    }
  }, [clearHistory])

  const { refreshOverview, inspect, inspectHttp } = createRunitHealthObservations({
    services, busy, readback, setBusy, setError, setNotice, setOverview,
    setReadback, setRecovery, httpPort, httpPath, setHttpResult, beginInspection,
  })
  const confirmation = useActionConfirmation(
    JSON.stringify([services, recovery]), busy === null && services !== null,
  )
  const { setHeartbeat, reviewRecovery, recoverOnce } = createRunitHealthRecovery({
    services, busy, recovery, setBusy, setError, setNotice, confirm: confirmation.confirm,
    setReadback, setRecovery, setHttpResult,
  })

  const renderDetails = (name: string, afterRecovery: () => Promise<void>) => <>
    {recovery && recovery.name === name && <div className="space-y-2 border-t pt-3" aria-label="Reviewed recovery eligibility">
      <p className="text-sm font-medium">Recovery review: {recovery.name}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>Runit: {recovery.observed}</span>
        <span>Recovery: {recovery.action === "start" ? "eligible" : "blocked"}</span>
        <span>Attempts: {recovery.attempts}/{recovery.maxAttempts}</span>
      </div>
      <p className="text-xs text-muted-foreground">
        Reason: {recovery.reason}. Application readiness remains unverified.
        {recovery.nextEligibleAt && " Cooldown ends: " +
          new Date(recovery.nextEligibleAt).toLocaleString() + "."}
        {recovery.windowEndsAt && " Retry window ends: " +
          new Date(recovery.windowEndsAt).toLocaleString() + "."}
      </p>
      {recovery.action === "start" && <Button variant="outline"
        disabled={busy !== null}
        onClick={() => void recoverOnce(afterRecovery)}>Request one recovery start</Button>}
    </div>}
    {readback && readback.name === name && <div className="space-y-2 border-t pt-3" role="status">
      <p className="text-sm font-medium">{readback.name}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>Runit: {readback.observed}</span>
        <span>Process: {readback.process.status === "observed"
          ? "PID " + readback.process.pid + " · " + readback.process.uptimeSeconds + "s"
          : readback.process.status}</span>
        <span>App readiness: unverified</span>
        <span>Worker heartbeat: {readback.heartbeat.mode === "disabled"
          ? "off" : readback.heartbeat.status}</span>
        <span>Autostart: {readback.autostart === null
          ? "unknown" : readback.autostart ? "enabled" : "disabled"}</span>
      </div>
      {services?.some(service => service.name === readback.name &&
          (service.template === "heartbeat-worker-v1" || service.template === "python-heartbeat-v1")) &&
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Heartbeat threshold for manual checks. No automatic restart.
          </p>
          <div className="flex flex-wrap gap-2" aria-label="Worker heartbeat policy">
            {(["disabled", "180", "300", "600"] as const).map(choice => <Button
              key={choice} variant={
                (choice === "disabled" && readback.heartbeat.mode === "disabled") ||
                (choice !== "disabled" && readback.heartbeat.staleAfterSeconds === Number(choice))
                  ? "secondary" : "outline"}
              disabled={busy !== null}
              onClick={() => { clearHistory(); setOverview(null); void setHeartbeat(readback.name, choice) }}>
              {choice === "disabled" ? "Off" : Number(choice) / 60 + " min"}
            </Button>)}
          </div>
          {readback.heartbeat.lastOutputAt && <p className="text-xs text-muted-foreground">
            Last matching heartbeat output: {new Date(readback.heartbeat.lastOutputAt).toLocaleString()}
          </p>}
        </div>}
      {services?.some(service => service.name === readback.name &&
          service.registered && !service.protected && service.template !== undefined) ?
        <div className="space-y-2 border-t pt-3" aria-label="Manual HTTP readiness">
        <p className="text-sm font-medium">Manual HTTP readiness · owned worker only</p>
        <p className="text-xs text-muted-foreground">
          One GET to the verified worker’s loopback listener. No credentials, redirects or schedule.
        </p>
        <div className="flex flex-wrap gap-2">
          <label className="text-xs">Local port (1024–65535)
            <input aria-label="Worker loopback port" type="number" min={1024} max={65535}
              value={httpPort} onChange={event => { setHttpPort(event.target.value); setHttpResult(null) }}
              className="mt-1 block w-32 rounded-md border bg-background p-2 text-sm"
              placeholder="3000" />
          </label>
          <label className="text-xs">Path (no query parameters)
            <input aria-label="Worker readiness path" type="text" maxLength={97}
              value={httpPath} onChange={event => { setHttpPath(event.target.value); setHttpResult(null) }}
              className="mt-1 block w-48 rounded-md border bg-background p-2 text-sm"
              placeholder="/health" />
          </label>
        </div>
        <Button variant="outline" disabled={busy !== null ||
          !/^[0-9]{4,5}$/.test(httpPort) ||
          Number(httpPort) < 1024 || Number(httpPort) > 65535 ||
          !/^\/(?:[a-zA-Z0-9._~-]|\/){0,96}$/.test(httpPath) ||
          httpPath.startsWith("//") || httpPath.includes("/../") ||
          httpPath.endsWith("/..")}
          onClick={() => void inspectHttp()}>
          {busy === "__http__" ? "Checking…" : "Check owned HTTP endpoint once"}
        </Button>
        {httpResult && <div role="status" className="space-y-1 text-xs">
          <p>HTTP readiness: {httpResult.status}
            {httpResult.httpStatus !== null ? " · HTTP " + httpResult.httpStatus : ""}
            {" · " + httpResult.reason}</p>
          <p>Observed: {new Date(httpResult.checkedAt).toLocaleString()}.
            Readiness is a point-in-time result only.</p>
        </div>}
        </div> :
        <p className="text-xs text-muted-foreground">
          HTTP readiness for delegated services is managed under Hosting.
          This manual probe is limited to attested standalone workers.
        </p>}
      {readback.process.status === "observed" &&
        <p className="text-xs text-muted-foreground">
          Proc start ticks: {readback.process.startTicks} · ownership corroborated; readiness unverified.
        </p>}
      <p className="text-xs text-muted-foreground">
        Log write: {readback.logEvidence === "log-write" && readback.lastLogWriteAt
          ? new Date(readback.lastLogWriteAt).toLocaleString()
          : readback.logEvidence === "untrusted" ? "untrusted path" : "no recent evidence available"}
      </p>
      <p className="text-xs text-muted-foreground">
        Observed: {new Date(readback.checkedAt).toLocaleString()}.
        Process state does not establish app readiness.
      </p>
    </div>}

    {history?.name === name && services?.some(service => service.name === name) &&
      <RunitInspectionHistory samples={history.samples} />}
  </>
  const renderActions = (service: VerifiedService) => <div className="flex flex-wrap gap-2">
    <Button variant="outline" disabled={busy !== null}
      onClick={() => {
        if (history && history.name !== service.name) clearHistory()
        setHttpPort(""); setHttpPath("/health"); void inspect(service)
      }}>
      {busy === service.name ? "Inspecting…" : "Inspect health"}
    </Button>
    {(service.template === "heartbeat-worker-v1" || service.template === "python-heartbeat-v1") &&
      <Button variant="outline" disabled={busy !== null}
        onClick={() => void reviewRecovery(service)}>Review recovery</Button>}
  </div>
  const renderOverviewAction = () => <Button variant="outline" disabled={busy !== null || !services?.length}
    onClick={() => void refreshOverview()}>
    {busy === "__overview__" ? "Reading…" : "Inspect all workers"}
  </Button>
  const renderOverviewSummary = () => overview && <div role="status" className="space-y-1 text-xs text-muted-foreground">
    <p>{overview.rows.length} checked · {overview.rows.filter(row => row.status === "unavailable" || needsAttention(row.health)).length} need attention · {overview.blockedRegistrations} unverified registrations</p>
    {overview.truncated && <p role="alert">Worker limit exceeded; snapshot incomplete.</p>}
    <p>Observed {new Date(overview.checkedAt).toLocaleString()} · readiness unverified</p>
  </div>
  const renderRowStatus = (name: string) => {
    const row = overview?.rows.find(item => item.name === name)
    if (!row) return null
    if (row.status === "unavailable") return <Badge variant="outline">Health unverified</Badge>
    return <Badge variant={needsAttention(row.health) ? "destructive" : "outline"}>
      {needsAttention(row.health) ? "Needs inspection" : "Observed · readiness unverified"}
    </Badge>
  }
  const renderSnapshot = (name: string) => {
    const row = overview?.rows.find(item => item.name === name)
    if (!row || row.status !== "observed" || readback?.name === name) return null
    const sample = row.health
    return <p className="text-xs text-muted-foreground" role="status">
      Last snapshot: {sample.observed} · Heartbeat: {sample.heartbeat.mode === "disabled" ? "off" : sample.heartbeat.status}
      {" · Process: "}{sample.process.status === "observed"
        ? "PID " + sample.process.pid + " · " + sample.process.uptimeSeconds + "s"
        : sample.process.status}
      {" · readiness unverified"}
    </p>
  }
  const renderFeedback = () => <>
    {error && <p role="alert" className="text-xs">{error}</p>}
    {notice && <p role="status" className="text-xs">{notice}</p>}
    {confirmation.dialog}
  </>
  return { busy: healthBusy, reset, renderOverviewAction, renderOverviewSummary, renderRowStatus,
    renderActions, renderDetails, renderSnapshot, renderFeedback }
}
