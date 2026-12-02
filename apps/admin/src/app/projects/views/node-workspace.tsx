import { useEffect, type ReactNode } from "react"
import { ProjectWorkspace, ProjectWorkspacePanel, WorkspaceCard } from "@/components/project-workspace"
import { TrafficPanel } from "@/components/traffic-panel"
import { NodeLifecycleActions } from "../node-lifecycle-actions"
import { NodeRuntimeDetails } from "../node-runtime-details"
import { NodeRuntimeHistory } from "../node-runtime-history"
import { NodeProjectLogFeedback } from "../node-project-log-feedback"
import { NodeAccessView } from "./node-access-view"
import { NodeBuildView } from "./node-build-view"
import { NodeDataView } from "./node-data-view"
import { NodeRecoveryView } from "./node-recovery-view"
import { NodeReleasesView } from "./node-releases-view"
import { NodeRemoveView } from "./node-remove-view"
import { NodeRuntimeView } from "./node-runtime-view"
import { NodeSourceView } from "./node-source-view"
import { NodeProjectSummary } from "./node-project-summary"
import { NodeFeedback, scopedNodeController } from "./node-feedback"
import type { SelectedNodeController } from "../state/use-node-project-controller"

const tabs = [
  ["overview", "Overview"], ["source", "Source"], ["build", "Dependencies & build"],
  ["deployments", "Deployments"], ["logs", "Logs"], ["traffic", "Traffic"],
  ["data", "Data"], ["settings", "Settings"],
] as const
export function nodeWorkspaceTab(value: string | null) {
  return value !== null && tabs.some(([key]) => key === value) ? value : "overview"
}

export function NodeWorkspace({ controller: c, tab, onTab, onRemoved, back, feedback, refreshVersion = 0 }: {
  controller: SelectedNodeController; tab: string; onTab: (tab: string) => void; onRemoved: () => void
  back?: ReactNode; feedback?: ReactNode; refreshVersion?: number
}) {
  const { selected, runtime, approved, setApproved, busy, ownerAuthorized, executionEnabled,
    action, runRuntimeAction, plan, loadLogs, logLines, logsLoading, logsError, logsChecked } = c
  useEffect(() => {
    if (tab !== "logs") return
    let active = true
    void Promise.resolve().then(() => {
      if (active) return loadLogs(selected.id)
    }).catch(() => {})
    return () => { active = false }
  }, [tab, selected.id, loadLogs, refreshVersion])
  const approval = <label className="inline-flex min-h-11 max-w-full cursor-pointer items-center gap-2 text-sm">
    <input type="checkbox" className="size-4 shrink-0" aria-label="Approve local Node execution" checked={approved}
      onChange={event => setApproved(event.target.checked)} />
    Approve running this trusted application.
  </label>
  return <ProjectWorkspace label="Application sections" tabs={tabs} value={tab} disabled={busy}
    onTab={value => { if (!busy) onTab(value) }}
    summary={<WorkspaceCard title={selected.name} action={back}>
      <div className="flex flex-wrap items-center justify-between gap-3" data-node-summary-row="">
        <NodeProjectSummary controller={c} compact />
        <NodeLifecycleActions compact runtime={runtime} approved={approved} onApprove={setApproved}
          disabled={busy || !ownerAuthorized || !executionEnabled}
          onAction={(op, message) => action(() => runRuntimeAction(selected.id, op, { approved: true }, message))} />
      </div>
      {feedback}
    </WorkspaceCard>}>
      <ProjectWorkspacePanel value="overview">
        {tab === "overview" && <>
          <WorkspaceCard title="Runtime operations">
            {runtime && selected.candidateRelease && selected.candidateRelease !== runtime.activeRelease && approval}
            <NodeRuntimeView controller={scopedNodeController(c, "runtime")} standalone />
            <NodeFeedback controller={c} showDiagnostics={false} scope="runtime" />
          </WorkspaceCard>
        </>}
      </ProjectWorkspacePanel>
      <ProjectWorkspacePanel value="source">{tab === "source" && <NodeSourceView controller={scopedNodeController(c, "source")} standalone />}</ProjectWorkspacePanel>
      <ProjectWorkspacePanel value="build">{tab === "build" && <>
        <NodeBuildView controller={c} standalone />
      </>}</ProjectWorkspacePanel>
      <ProjectWorkspacePanel value="deployments">{tab === "deployments" && <>
        <NodeReleasesView controller={c} standalone />
        <NodeRecoveryView controller={scopedNodeController(c, "rollback")} standalone approval={runtime?.previousGoodRelease ? approval : undefined} />
        <NodeRuntimeHistory standalone history={runtime?.history ?? []} />
      </>}</ProjectWorkspacePanel>
      <ProjectWorkspacePanel value="logs">{tab === "logs" && <>
        <WorkspaceCard title="Runtime logs">
          <NodeProjectLogFeedback lines={logLines} loading={logsLoading} error={logsError} checked={logsChecked} />
          {!logsChecked && !logsLoading && !logsError && <p className="text-muted-foreground">Loading logs…</p>}
        </WorkspaceCard>
      </>}</ProjectWorkspacePanel>
      <ProjectWorkspacePanel value="traffic">{tab === "traffic" && <TrafficPanel standalone key={selected.id} projectId={selected.id} kind="node" refreshVersion={refreshVersion} />}</ProjectWorkspacePanel>
      <ProjectWorkspacePanel value="data">{tab === "data" && <NodeDataView controller={c} standalone />}</ProjectWorkspacePanel>
      <ProjectWorkspacePanel value="settings">{tab === "settings" && <>
        {c.accessMode === "trusted-lan" && <NodeAccessView controller={c} />}
        <NodeRuntimeDetails standalone runtime={runtime} plan={plan} buildReview={null} dependencyReview={null} />
        <WorkspaceCard title="Danger zone"><NodeRemoveView controller={c} onRemoved={onRemoved} /></WorkspaceCard>
      </>}</ProjectWorkspacePanel>
  </ProjectWorkspace>
}
