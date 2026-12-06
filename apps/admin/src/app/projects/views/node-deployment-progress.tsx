import { WorkspaceCard } from "@/components/project-workspace"
import { Button } from "@/components/ui/button"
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

/** Navigation and observation only; all mutations stay in existing workspace actions. */
export function NodeDeploymentProgress({ controller: c, onTab, displayProgress }: {
  controller: ProgressState; onTab: (tab: string) => void; displayProgress?: ReturnType<typeof deploymentProgress>
}) {
  const progress = displayProgress ?? deploymentProgress(c)
  return <WorkspaceCard title="Deployment preparation">
    <dl className="grid gap-3 text-sm" aria-label="Deployment progress" aria-busy={c.busy}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><dt className="text-muted-foreground">Source</dt><dd>{progress.source}</dd></div>
        <Button variant="outline" disabled={c.busy} onClick={() => onTab("source")}>Open source</Button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><dt className="text-muted-foreground">Dependencies and build</dt><dd>{progress.preparation}</dd></div>
        <Button variant="outline" disabled={c.busy} onClick={() => onTab("build")}>Open dependencies</Button>
      </div>
      <div><dt className="text-muted-foreground">Local deployment</dt><dd>{progress.deployment}</dd></div>
      <div><dt className="text-muted-foreground">HTTP readiness</dt><dd>{progress.readiness}</dd></div>
      <div><dt className="text-muted-foreground">Loopback port</dt><dd>{progress.port}</dd></div>
      <div><dt className="text-muted-foreground">Startup contract</dt><dd><code>node server.mjs</code> · <code>NODE_ENV=production</code> · host-provided <code>PORT</code></dd></div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><dt className="text-muted-foreground">Persistent data</dt><dd>Inspect private data scope before deployment. Source releases are not persistent storage.</dd></div>
        <Button variant="outline" disabled={c.busy} onClick={() => onTab("data")}>Open data</Button>
      </div>
    </dl>
    <p className="text-xs text-muted-foreground">Use the runtime controls above for explicit local deployment and HTTP readiness. No automatic installation, execution or publication. Additional application environment variables are not configured here.</p>
  </WorkspaceCard>
}
