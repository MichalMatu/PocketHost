import { type HostingHeadingRef } from "@/app/hosting/use-hosting-route-focus"
import { hostingHttpLabel } from "@/app/hosting/hosting-status"
import { tabs } from "./node-workspace-route"
import { useEffect, type ReactNode } from "react"
import { Activity, History } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { useNodeReadiness } from "../use-node-readiness"
import type { GitHubNodeSelection } from "@/app/hosting/github-node-selection"
import { ProjectWorkspace, ProjectWorkspacePanel, WorkspaceCard } from "@/components/project-workspace"
import { TrafficPanel } from "@/components/traffic-panel"
import { StaticPublicAccessPanel } from "@/app/sites/static-public-access-panel"
import { SiteProcessSummary } from "@/app/sites/site-card-details"
import { localEventTime, shortRelease } from "../node-project-display"
import { NodeLifecycleActions } from "../node-lifecycle-actions"
import { NodeRuntimeDetails } from "../node-runtime-details"
import { NodeRuntimeHistory } from "../node-runtime-history"
import { NodeReadinessObservations } from "../node-readiness-observations"
import { NodeProjectLogFeedback } from "../node-project-log-feedback"
import { HostingRecoveryPanel } from "../../hosting/hosting-recovery-panel"
import { OperationRecovery } from "../../hosting/operation-recovery"
import { ProjectBackupsPanel } from "../../hosting/project-backups-panel"
import { NodeAccessView } from "./node-access-view"
import { NodeBuildView } from "./node-build-view"
import { NodeDataView } from "./node-data-view"
import { NodeRecoveryView } from "./node-recovery-view"
import { NodeReleasesView } from "./node-releases-view"
import { NodeRemoveView } from "./node-remove-view"
import { NodeRuntimeOperations, NodeLocalResponseAction, NodeLocalResponseBody } from "./node-runtime-view"
import { NodeDeploymentProgress } from "./node-deployment-progress"
import { NodeSourceView } from "./node-source-view"
import { NodeProjectSummary } from "./node-project-summary"
import { NodeFeedback } from "./node-feedback"
import { scopedNodeController } from "./node-feedback-scope"
import { sameNodeRevision, type NodeRefreshSample } from "./node-refresh-state"
import type { SelectedNodeController } from "../state/use-node-project-controller"

export function NodeWorkspace({ controller: c, tab, onTab, onRemoved, feedback, refreshVersion = 0, refreshSample = null, githubSelection, headingRef, onCheck }: {
  headingRef?: HostingHeadingRef; onCheck?: () => void
  controller: SelectedNodeController; tab: string; onTab: (tab: string) => void; onRemoved: () => void
  feedback?: ReactNode; refreshVersion?: number; refreshSample?: NodeRefreshSample | null
  githubSelection?: GitHubNodeSelection
}) {
  const { selected, runtime, approved, setApproved, busy, ownerAuthorized, executionEnabled,
    action, runRuntimeAction, plan, loadLogs, logLines, logsLoading, logsError, logsChecked } = c
  const recoveringRuntime = !runtime && c.runtimeRecoveryId === selected.id && Boolean(c.error)
  const direct = c.accessMode === "trusted-lan"
  const readiness = useNodeReadiness(scopedNodeController(c, "readiness"))
  const httpObservation = c.health ? c.health.ready ?? "not-probed" :
    c.feedbackScope === "readiness" && c.error ? "check-failed" : null
  useEffect(() => {
    if (tab !== "logs") return
    let active = true
    void Promise.resolve().then(() => {
      if (active) return loadLogs(selected.id)
    }).catch(() => {})
    return () => { active = false }
  }, [tab, selected.id, loadLogs, refreshVersion])
  // The pending sample is used solely for summary geometry, not for execution gates.
  const pending = busy && c.pendingView?.project === selected ? c.pendingView : null
  const sample = busy && refreshSample && sameNodeRevision(refreshSample.project, selected) &&
    refreshSample.accessMode === c.accessMode && refreshSample.ownerAuthorized === ownerAuthorized ? refreshSample : null
  const summaryRuntime = runtime ?? (c.initialInspectionPending && ownerAuthorized ? c.runtimePresentation : null) ??
    (busy ? sample?.runtime ?? pending?.runtime ?? null : null)
  const readingOverview = c.initialInspectionPending && !summaryRuntime
  const needsPreparation = !summaryRuntime || summaryRuntime.state === "unknown" ||
    !selected.candidateRelease || c.editorDirty || selected.candidateRelease !== summaryRuntime.activeRelease ||
    selected.candidateRelease !== summaryRuntime.lastGoodRelease
  const activeVersion = c.releasesChecked && !c.releasesError && c.releases.find(release =>
    release.id === summaryRuntime?.activeRelease && release.sourceIntegrity === "verified")
  const activation = summaryRuntime?.activeRelease ? [...summaryRuntime.history].reverse().find(event =>
    event.release === summaryRuntime.activeRelease && ["start", "update", "rollback"].includes(event.action)) : undefined
  const lanPort = summaryRuntime?.lanPort
  const httpReady = c.health?.state === "running" && c.health.ready === true &&
    c.health.release === summaryRuntime?.activeRelease
  const openAddress = direct && summaryRuntime?.state === "running" && lanPort &&
    typeof window !== "undefined" ? "http://" + window.location.hostname + ":" + lanPort + "/" : null
  const approval = <label className="inline-flex min-h-11 max-w-full cursor-pointer items-center gap-2 text-sm">
    <input type="checkbox" className="size-4 shrink-0" aria-label="Approve local Node execution" checked={approved} disabled={busy}
      onChange={event => setApproved(event.target.checked)} />
    Approve running this trusted application.
  </label>
  return <ProjectWorkspace label="Application sections" tabs={tabs} value={tab} disabled={busy}
    onTab={value => { if (!busy) onTab(value) }}
    summary={<WorkspaceCard title={<span ref={headingRef}>{selected.name}</span>}>
      <div className="space-y-4" data-node-summary-row="" aria-busy={busy}>
        <NodeProjectSummary controller={{ ...c, runtime: summaryRuntime }} compact httpStatus={<span className="min-w-36 shrink-0">
          <Badge variant="outline" role="status">HTTP readiness: {hostingHttpLabel(httpObservation, readiness.checking)}</Badge>
        </span>} />
        {readingOverview ? <div className="flex flex-wrap gap-2" aria-label="Reading runtime actions" aria-busy="true">
          <Button variant="outline" disabled>Open application</Button>
          <Button variant="outline" disabled>Restart</Button>
          <Button variant="outline" disabled>Stop</Button>
          <Button variant="outline" disabled>Verify HTTP</Button>
        </div> : <NodeLifecycleActions compact direct={direct} projectId={selected.id} projectName={selected.name} runtime={summaryRuntime} approved={approved} onApprove={setApproved}
          disabled={busy || !ownerAuthorized || !executionEnabled}
          leading={openAddress && <a className={buttonVariants({ variant: "outline" })} target="_blank" rel="noopener noreferrer" href={openAddress}>{httpReady ? "Open application" : "Open local address"}</a>}
          onAction={(op, message) => action(() => runRuntimeAction(selected.id, op, { approved: true }, message))}>
          <Button variant="outline" disabled={busy || recoveringRuntime} onClick={readiness.verify}><Activity aria-hidden="true" />Verify HTTP</Button>
        </NodeLifecycleActions>}
      </div>
      {!readiness.checking && runtime?.state === "running" &&
        c.health?.state === "running" && c.health.release === runtime.activeRelease &&
        c.health.ready === false && <p role="status" className="text-sm text-muted-foreground">
          Node is running, but the readiness check did not pass{runtime.port ? ` on device port ${runtime.port}` : ""}.
          Open Logs for details, then run Verify HTTP again.
        </p>}
      <NodeFeedback controller={c} showDiagnostics={false} scope="readiness" />
      {feedback}
      {!busy && ownerAuthorized && recoveringRuntime && <OperationRecovery focusCheck
        onCheck={onCheck}
        onOpenLogs={tab !== "logs" ? () => onTab("logs") : undefined} />}
    </WorkspaceCard>}>
      <ProjectWorkspacePanel value="overview">
        {tab === "overview" && <SiteProcessSummary pending={readingOverview} site={{ state: summaryRuntime?.state === "running" ? "running" : summaryRuntime?.state === "stopped" ? "stopped" : "unknown",
          activeRelease: summaryRuntime?.activeRelease ?? null, pid: summaryRuntime?.metrics?.pid ?? null,
          startTicks: summaryRuntime?.metrics?.startTicks ?? null, memoryBytes: summaryRuntime?.metrics?.memoryBytes ?? null,
          uptimeSeconds: summaryRuntime?.metrics?.uptimeSeconds ?? null }} details={[
          { label: "Runtime environment", value: "Node.js" },
          { label: "Application version", value: activeVersion ? activeVersion.dependencyPlan.packageVersion : c.initialInspectionPending || c.releasesLoading ? "Reading…" : "Not verified" },
          { label: "Last activation", value: activation ? localEventTime(activation.at) : readingOverview ? "Reading…" : "Not recorded" },
          { label: "Rollback target", value: summaryRuntime ? summaryRuntime.previousGoodRelease ? shortRelease(summaryRuntime.previousGoodRelease) : "None" : readingOverview ? "Reading…" : "Not verified", title: summaryRuntime?.previousGoodRelease ?? undefined },
        ]} />}
        {tab === "overview" && !c.initialInspectionPending && !recoveringRuntime && needsPreparation && <WorkspaceCard title="Next step">
          <Button variant="outline" disabled={busy} onClick={() => onTab("deployments")}>Open Deployments</Button>
        </WorkspaceCard>}
      </ProjectWorkspacePanel>
      <ProjectWorkspacePanel value="source">{tab === "source" && <NodeSourceView controller={scopedNodeController(c, "source")} standalone githubSelection={githubSelection} />}</ProjectWorkspacePanel>
      <ProjectWorkspacePanel value="build">{tab === "build" && <>
        <NodeBuildView controller={c} standalone refreshVersion={refreshVersion} />
      </>}</ProjectWorkspacePanel>
      <ProjectWorkspacePanel value="deployments">{tab === "deployments" && <>
        {needsPreparation && <WorkspaceCard title="Deploy application">
          <NodeDeploymentProgress controller={c} displayProgress={sample?.progress} />
          {!direct && summaryRuntime && selected.candidateRelease && selected.candidateRelease !== summaryRuntime.activeRelease && approval}
          <NodeRuntimeOperations controller={scopedNodeController(c, "runtime")} readiness={readiness} standalone
            displayRuntime={summaryRuntime} displayPlan={plan ?? sample?.plan ?? pending?.plan ?? null}
            displayExecutionEnabled={sample?.executionEnabled ?? pending?.executionEnabled ?? executionEnabled} />
          <NodeFeedback controller={c} showDiagnostics={false} scope="runtime" />
        </WorkspaceCard>}
        <NodeReleasesView controller={c} standalone />
        {direct && <WorkspaceCard title="Rollback"
          action={<Button variant="outline" disabled={busy || !ownerAuthorized || !runtime?.previousGoodRelease || runtime.state === "unknown" || !executionEnabled}
            onClick={() => action(() => runRuntimeAction(selected.id, "rollback", { approved: true },
              "Previous verified Node release restored by host."))}><History aria-hidden="true" />Rollback</Button>}>
          {runtime?.previousGoodRelease && <p className="text-sm break-all">{shortRelease(runtime.previousGoodRelease)}</p>}
        </WorkspaceCard>}
        {!direct && <NodeRecoveryView controller={scopedNodeController(c, "rollback")} standalone approval={runtime?.previousGoodRelease ? approval : undefined} />}
        <NodeRuntimeHistory standalone history={runtime?.history ?? []} />
        <NodeReadinessObservations standalone samples={readiness.samples} />
      </>}</ProjectWorkspacePanel>
      <ProjectWorkspacePanel value="logs">{tab === "logs" && <>
        <WorkspaceCard title="Runtime logs">
          <NodeProjectLogFeedback lines={logLines} loading={logsLoading} error={logsError} checked={logsChecked} />
        </WorkspaceCard>
      </>}</ProjectWorkspacePanel>
      <ProjectWorkspacePanel value="traffic">{tab === "traffic" && <TrafficPanel standalone key={selected.id} projectId={selected.id} kind="node" refreshVersion={refreshVersion} />}</ProjectWorkspacePanel>
      <ProjectWorkspacePanel value="data">{tab === "data" && <NodeDataView controller={c} standalone />}</ProjectWorkspacePanel>
      <ProjectWorkspacePanel value="public-access">{tab === "public-access" && (ownerAuthorized ?
        <StaticPublicAccessPanel kind="node" siteId={selected.id} siteName={selected.name} nodeRead={c.getJson}
          running={runtime?.state === "running"} disabled={busy || !ownerAuthorized} refreshToken={refreshVersion} /> :
        <WorkspaceCard title="Public access"><p className="text-sm text-muted-foreground">Owner access is required.</p></WorkspaceCard>)}</ProjectWorkspacePanel>
      <ProjectWorkspacePanel value="backups">{tab === "backups" && (ownerAuthorized ?
        <ProjectBackupsPanel target={{ kind: "node", id: selected.id,
          captureAllowed: runtime?.state === "stopped" || runtime?.state === "not-provisioned" }}
          disabled={busy || !ownerAuthorized} refreshVersion={refreshVersion} runWrite={job => action(job)} /> :
        <WorkspaceCard title="Project backups"><p className="text-sm text-muted-foreground">Owner access is required.</p></WorkspaceCard>)}</ProjectWorkspacePanel>
      <ProjectWorkspacePanel value="settings">{tab === "settings" && <>
        <HostingRecoveryPanel key={selected.id} kind="node" id={selected.id} token={c.token}
          readable={ownerAuthorized} enabled={!busy && ownerAuthorized && executionEnabled}
          refreshVersion={refreshVersion} runtimeRevision={JSON.stringify([runtime?.state, runtime?.desired, runtime?.activeRelease])}
          runWrite={job => action(job)} />
        {c.accessMode === "trusted-lan" && <NodeAccessView controller={c} />}
        <NodeRuntimeDetails standalone runtime={runtime} plan={plan} buildReview={null} dependencyReview={null} />
        <WorkspaceCard title="Local response" description="Read-only HTTP response" action={<NodeLocalResponseAction controller={scopedNodeController(c, "runtime")} />}>
          <NodeLocalResponseBody controller={c} />
          <NodeFeedback controller={c} showDiagnostics={false} scope="runtime" />
        </WorkspaceCard>
        <WorkspaceCard title="Project management"><NodeRemoveView standalone controller={c} onRemoved={onRemoved} /></WorkspaceCard>
      </>}</ProjectWorkspacePanel>
  </ProjectWorkspace>
}
