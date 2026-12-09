import { deploymentProgress, type ProgressState } from "./node-deployment-state"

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
