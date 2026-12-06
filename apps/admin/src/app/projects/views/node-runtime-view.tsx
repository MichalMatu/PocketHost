import { useState } from "react"
import { RefreshCw, Eye, Activity } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { parseNodeHealth, type RuntimeState, type RuntimePlan } from "../node-project-client"
import { NodeRuntimeDetails } from "../node-runtime-details"
import { NodeReadinessObservations, appendReadinessObservation, type ReadinessObservation } from "../node-readiness-observations"
import { NodeProjectLogFeedback } from "../node-project-log-feedback"
import { TrafficPanel } from "@/components/traffic-panel"
import type { SelectedNodeController } from "../state/use-node-project-controller"

export function NodeRuntimeView({ controller, standalone = false, displayRuntime = controller.runtime, displayPlan = controller.plan,
  displayExecutionEnabled = controller.executionEnabled }: { controller: SelectedNodeController; standalone?: boolean;
  displayRuntime?: RuntimeState | null; displayPlan?: RuntimePlan | null; displayExecutionEnabled?: boolean }) {
  const { ownerAuthorized, runtime, plan, buildReview, dependencyReview, selected, busy, action, loadRuntime, setMessage, canPublish, runRuntimeAction, setHealth, readScoped, invalidateRead, beginInspection, resetLogs, setApproved, setPreview, loadLogs, preview, health, logLines, logsLoading, logsError, logsChecked } = controller
  const [checking, setChecking] = useState(false)
  const [history, setHistory] = useState<{ projectId: string; samples: ReadinessObservation[] } | null>(null)
  const samples = history?.projectId === selected.id ? history.samples : []
  return <>
    {!ownerAuthorized && <p role="status" className="text-xs text-muted-foreground">
      Read-only · <a href="#node-owner-access" className="underline underline-offset-4">Unlock owner access</a>
    </p>}
    {!standalone && <NodeRuntimeDetails runtime={runtime} plan={plan}
      buildReview={buildReview} dependencyReview={dependencyReview} />}
    {!standalone && <TrafficPanel key={selected.id} projectId={selected.id} kind="node" />}
    {!standalone && plan && (plan.missingTools.length > 0 || plan.conflicts.length > 0 ||
        (plan.dependencyIssues?.length ?? 0) > 0) &&
      <p role="alert" className="text-sm text-destructive">{[
        ...plan.missingTools, ...plan.conflicts, ...(plan.dependencyIssues ?? []),
      ].join(", ")}</p>}
    <div className="flex flex-wrap gap-2">
      <Button disabled={busy} variant="outline" onClick={() => action(async () => {
        await loadRuntime(selected.id); setMessage("Runtime status and plan refreshed.")
      })}><RefreshCw aria-hidden="true" />Review plan</Button>
      {(!standalone || selected.candidateRelease !== displayRuntime?.activeRelease) && <Button disabled={!canPublish} variant={canPublish ? "default" : "outline"}
        className={!canPublish ? "cursor-not-allowed opacity-35" : undefined}
        title={!canPublish ? "Unlock owner access, review the plan, approve execution and select an eligible staged release." : "Publish the reviewed release"}
        onClick={() => action(async () => {
          await runRuntimeAction(selected.id, "deploy",
            { approved: true, release: selected.candidateRelease },
            "Owned Node release started and readiness verified by host.")
        })}>{displayRuntime?.activeRelease ? "Publish update" : "Deploy selected release"}</Button>}
      <Button variant="outline" disabled={busy} onClick={() => action(async () => {
        // Keep the result slot mounted without presenting a stale readiness result.
        setChecking(true)
        setHealth(null)
        const started = performance.now()
        try {
          const response = await readScoped(selected.id, "health")
          if (!response) return
          const observed = parseNodeHealth(response.health)
          // A host may have switched releases or stopped since the last
          // runtime read. Any changed state or release invalidates the
          // old plan, even when readiness was not probed.
          const runtimeChanged = runtime !== null && (
            observed.release !== runtime.activeRelease ||
            observed.state !== runtime.state
          )
          if (runtimeChanged ||
              (observed.ready === true && runtime?.state !== "running")) {
            invalidateRead()
            beginInspection()
            resetLogs()
            setApproved(false)
            setPreview(null)
            throw new Error("Node runtime changed since review. Inspect runtime again before acting.")
          }
          setHealth(observed)
          const sample = { ...observed, checkedAt: new Date().toISOString(), elapsedMs: Math.max(0, Math.round(performance.now() - started)) }
          setHistory(previous => ({ projectId: selected.id, samples: appendReadinessObservation(
            previous?.projectId === selected.id ? previous.samples : [], sample,
          ) }))
        } finally { setChecking(false) }
      })}><Activity aria-hidden="true" />Check live readiness</Button>
      <Button variant="outline" disabled={busy || !ownerAuthorized ||
        runtime?.state !== "running" || !runtime?.activeRelease}
        onClick={() => action(async () => {
          // Do not retain a previous page body while a new inspection is pending or fails.
          setPreview(null)
          const expectedRelease = runtime?.activeRelease
          if (!expectedRelease) throw new Error("Review current Node runtime before preview.")
          const response = await readScoped(selected.id, "preview")
          if (!response) return
          const value = response.preview as Record<string, unknown> | undefined
          if (!value || typeof value.release !== "string" ||
            !/^r-[a-f0-9]{32}$/.test(value.release) ||
            value.release !== expectedRelease ||
            typeof value.body !== "string" || value.body.length > 8192)
            throw new Error("Invalid private Node preview response")
          setPreview({ release: value.release, body: value.body })
          setMessage("Private loopback response inspected as plain text, not published.")
        })}><Eye aria-hidden="true" />Preview local response</Button>
      {!standalone && <Button variant="outline" disabled={busy} onClick={() => action(async () => {
        const current = await loadLogs(selected.id)
        if (current) setMessage("Bounded runit logs loaded.")
      })}>View logs</Button>}
    </div>
    {standalone && displayPlan && (displayPlan.missingTools.length > 0 || displayPlan.conflicts.length > 0 ||
        (displayPlan.dependencyIssues?.length ?? 0) > 0) && <p role="alert" className="text-sm text-destructive">
      {[...displayPlan.missingTools, ...displayPlan.conflicts, ...(displayPlan.dependencyIssues ?? [])].join(", ")}
    </p>}
    {standalone && displayPlan && <p className="text-xs text-muted-foreground" aria-label="Node runtime plan" aria-busy={busy}>
      Plan: {displayPlan.reason} · Dependencies: {displayPlan.dependencyCount ?? "unknown"} · Node: {displayPlan.nodeVersion ?? "unknown"} · npm: {displayPlan.npmVersion ?? "unknown"}
    </p>}
    {standalone && <div><Badge variant="outline" role="status">HTTP: {checking ? "Checking" :
      !health ? "Not checked" : health.ready === true ? "Ready" : health.ready === false ? "Not ready" : "Not probed"}</Badge></div>}
    <NodeReadinessObservations samples={samples} />
    {!displayExecutionEnabled && ownerAuthorized && (!standalone || displayRuntime !== null) && <p className="text-xs text-muted-foreground">
      Execution unavailable; review runtime permissions.
    </p>}
    {preview && <pre aria-label="Local Node response" className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md border p-3 text-xs">
      {preview.body}
    </pre>}
    {!standalone && <NodeProjectLogFeedback lines={logLines} loading={logsLoading} error={logsError} checked={logsChecked} />}
  </>
}
