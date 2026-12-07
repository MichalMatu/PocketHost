import type { SelectedNodeController } from "../state/use-node-project-controller"

type ProgressState = Pick<SelectedNodeController, "selected" | "editorDirty" | "plan" | "runtime" | "health" | "busy" | "ownerAuthorized" | "executionEnabled" | "canPublish" | "catalogState">

export function deploymentProgress(c: ProgressState) {
  const release = c.selected.candidateRelease
  const current = !c.busy && c.catalogState === "ready" && c.ownerAuthorized
  const staged = current && !!release && !c.editorDirty
  const plan = staged && c.plan?.release === release ? c.plan : null
  const active = staged && c.runtime?.activeRelease === release ? c.runtime : null
  const running = active?.state === "running"
  const readiness = running && c.health?.release === release && c.health.state === "running" ? c.health.ready : null
  return {
    source: !current ? "Not confirmed" : c.editorDirty ? "Unstaged draft" : staged ? "Candidate staged" : "Stage source first",
    preparation: !plan ? "Review required" : plan.allowed ? "Host plan ready" : plan.reason,
    deployment: !current ? "Not confirmed" : running ? "Candidate running" : active?.state === "stopped" ? "Candidate stopped" :
      c.canPublish ? "Ready for explicit deployment" : plan?.allowed && !c.executionEnabled ? "Execution unavailable" :
      plan?.allowed ? "Execution approval or review required" : "Preparation required",
    readiness: readiness === true ? "HTTP ready" : readiness === false ? "HTTP not ready" : "Not checked for running candidate",
    port: current && c.runtime && c.runtime.state !== "unknown" && c.runtime.port !== null ? String(c.runtime.port) :
      "Assigned by host at deployment",
  }
}

/** Presentation only; the summary and dedicated tabs own navigation and status. */
export function NodeDeploymentProgress({ controller: c, displayProgress }: {
  controller: ProgressState; displayProgress?: ReturnType<typeof deploymentProgress>
}) {
  const progress = displayProgress ?? deploymentProgress(c)
  const message = progress.source === "Not confirmed" ? "Deployment state unconfirmed. Refresh before acting." :
    progress.source === "Unstaged draft" ? "Validate and stage the draft in Source." :
    progress.source === "Stage source first" ? "Import and stage the application in Source." :
    progress.preparation !== "Host plan ready" ? "Review Dependencies & build before deployment." :
    progress.deployment === "Ready for explicit deployment" ? "Candidate ready to deploy." :
    progress.deployment === "Candidate stopped" ? "Candidate is stopped." :
    progress.deployment === "Candidate running" ? "Candidate is running." :
    "Deployment requires a verified plan and available execution."
  return <p role="status" aria-label="Deployment progress" aria-busy={c.busy} className="text-sm text-muted-foreground">{message}</p>
}
