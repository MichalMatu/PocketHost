import { RefreshCw, Eye, Activity } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { RuntimeState, RuntimePlan } from "../node-project-client"
import { useNodeReadiness } from "../use-node-readiness"
import { NodeRuntimeDetails } from "../node-runtime-details"
import { NodeReadinessObservations } from "../node-readiness-observations"
import { NodeProjectLogFeedback } from "../node-project-log-feedback"
import { TrafficPanel } from "@/components/traffic-panel"
import type { SelectedNodeController } from "../state/use-node-project-controller"

export function NodeRuntimeView({ controller }: { controller: SelectedNodeController }) {
  const readiness = useNodeReadiness(controller)
  return <NodeRuntimeOperations controller={controller} readiness={readiness} />
}

export function NodeRuntimeOperations({ controller, readiness, standalone = false, displayRuntime = controller.runtime, displayPlan = controller.plan,
  displayExecutionEnabled = controller.executionEnabled }: { controller: SelectedNodeController; standalone?: boolean;
  readiness: ReturnType<typeof useNodeReadiness>;
  displayRuntime?: RuntimeState | null; displayPlan?: RuntimePlan | null; displayExecutionEnabled?: boolean }) {
  const { ownerAuthorized, runtime, plan, buildReview, dependencyReview, selected, busy, action, loadRuntime, setMessage, canPublish, runRuntimeAction, loadLogs, logLines, logsLoading, logsError, logsChecked } = controller
  const { samples, verify } = readiness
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
      {!standalone && <Button disabled={busy} variant="outline" onClick={() => action(async () => {
        await loadRuntime(selected.id); setMessage("Runtime status and plan refreshed.")
      })}><RefreshCw aria-hidden="true" />Review plan</Button>}
      {(!standalone || selected.candidateRelease !== displayRuntime?.activeRelease) && <Button disabled={!canPublish} variant={canPublish ? "default" : "outline"}
        title={!canPublish ? "A prepared staged release and available runtime are required." : "Deploy the staged release"}
        onClick={() => action(async () => {
          await runRuntimeAction(selected.id, "deploy",
            { approved: true, release: selected.candidateRelease },
            "Owned Node release started and readiness verified by host.")
        })}>{displayRuntime?.activeRelease ? (standalone ? "Deploy update" : "Publish update") : "Deploy selected release"}</Button>}
      {!standalone && <Button variant="outline" disabled={busy} onClick={verify}><Activity aria-hidden="true" />Check live readiness</Button>}
      {!standalone && <NodeLocalResponseAction controller={controller} />}
      {!standalone && <Button variant="outline" disabled={busy} onClick={() => action(async () => {
        const current = await loadLogs(selected.id)
        if (current) setMessage("Bounded runit logs loaded.")
      })}>View logs</Button>}
    </div>
    {standalone && displayPlan && (displayPlan.missingTools.length > 0 || displayPlan.conflicts.length > 0 ||
        (displayPlan.dependencyIssues?.length ?? 0) > 0) && <p role="alert" className="text-sm text-destructive">
      {[...displayPlan.missingTools, ...displayPlan.conflicts, ...(displayPlan.dependencyIssues ?? [])].join(", ")}
    </p>}
    {!standalone && <NodeReadinessObservations samples={samples} />}
    {!displayExecutionEnabled && ownerAuthorized && (!standalone || displayRuntime !== null) && <p className="text-xs text-muted-foreground">
      Execution unavailable; review runtime permissions.
    </p>}
    {!standalone && <NodeLocalResponseBody controller={controller} />}
    {!standalone && <NodeProjectLogFeedback lines={logLines} loading={logsLoading} error={logsError} checked={logsChecked} />}
  </>
}

export function NodeLocalResponseAction({ controller }: { controller: SelectedNodeController }) {
  const { busy, ownerAuthorized, runtime, selected, action, readScoped, setPreview, setMessage } = controller
  return <Button variant="outline" disabled={busy || !ownerAuthorized ||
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
}

export function NodeLocalResponseBody({ controller }: { controller: SelectedNodeController }) {
  const { preview } = controller
  return preview ? <pre aria-label="Local Node response" className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md border p-3 text-xs">
    {preview.body}
  </pre> : null
}
