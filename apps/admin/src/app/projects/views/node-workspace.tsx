import type { ReactNode } from "react"
import { TabsContent } from "@/components/ui/tabs"
import { ProjectWorkspace, WorkspaceCard } from "@/components/project-workspace"
import { Button } from "@/components/ui/button"
import { RefreshCw } from "lucide-react"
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
import type { SelectedNodeController } from "../state/use-node-project-controller"

const tabs = [
  ["overview", "Overview"], ["source", "Source"], ["build", "Dependencies & build"],
  ["deployments", "Deployments"], ["logs", "Logs"], ["traffic", "Traffic"],
  ["data", "Data"], ["settings", "Settings"],
] as const
export function nodeWorkspaceTab(value: string | null) {
  return value !== null && tabs.some(([key]) => key === value) ? value : "overview"
}

export function NodeWorkspace({ controller: c, tab, onTab, onRemoved, back, feedback }: {
  controller: SelectedNodeController; tab: string; onTab: (tab: string) => void; onRemoved: () => void
  back?: ReactNode; feedback?: ReactNode
}) {
  const { selected, runtime, approved, setApproved, busy, ownerAuthorized, executionEnabled,
    action, runRuntimeAction, plan, buildReview, dependencyReview, loadLogs, logLines, logsLoading, logsError, logsChecked } = c
  const approval = <label className="inline-flex min-h-11 max-w-full cursor-pointer items-center gap-2 text-sm">
    <input type="checkbox" className="size-4 shrink-0" aria-label="Approve local Node execution" checked={approved}
      onChange={event => setApproved(event.target.checked)} />
    Approve running this trusted application.
  </label>
  return <ProjectWorkspace label="Application sections" tabs={tabs} value={tab} disabled={busy}
    onTab={value => { if (!busy) onTab(value) }}
    summary={<WorkspaceCard title={selected.name} action={back}>
      <NodeProjectSummary controller={c} compact />
      <NodeLifecycleActions compact runtime={runtime} approved={approved} onApprove={setApproved}
        disabled={busy || !ownerAuthorized || !executionEnabled}
        onAction={(op, message) => action(() => runRuntimeAction(selected.id, op, { approved: true }, message))} />
      {feedback}
    </WorkspaceCard>}>
      <TabsContent value="overview" className="space-y-4">
        {tab === "overview" && <>
          <WorkspaceCard title="Runtime operations">
            {runtime && selected.candidateRelease && selected.candidateRelease !== runtime.activeRelease && approval}
            <NodeRuntimeView controller={c} standalone />
          </WorkspaceCard>
        </>}
      </TabsContent>
      <TabsContent value="source" className="space-y-4">{tab === "source" && <NodeSourceView controller={c} standalone />}</TabsContent>
      <TabsContent value="build" className="space-y-4">{tab === "build" && <>
        <NodeBuildView controller={c} standalone />
        <NodeRuntimeDetails standalone runtime={runtime} plan={plan} buildReview={buildReview} dependencyReview={dependencyReview} />
      </>}</TabsContent>
      <TabsContent value="deployments" className="space-y-4">{tab === "deployments" && <>
        <WorkspaceCard title="Release inventory"><NodeReleasesView controller={c} /></WorkspaceCard>
        {runtime?.previousGoodRelease && <WorkspaceCard title="Rollback approval">{approval}</WorkspaceCard>}
        <NodeRecoveryView controller={c} standalone />
        <NodeRuntimeHistory history={runtime?.history ?? []} />
      </>}</TabsContent>
      <TabsContent value="logs" className="space-y-4">{tab === "logs" && <>
        <WorkspaceCard title="Runtime logs" action={<Button variant="outline" disabled={busy || logsLoading} onClick={() => action(async () => {
          await loadLogs(selected.id)
        })}><RefreshCw aria-hidden="true" />Refresh logs</Button>}>
          <NodeProjectLogFeedback lines={logLines} loading={logsLoading} error={logsError} checked={logsChecked} />
          {!logsChecked && !logsLoading && !logsError && <p className="text-muted-foreground">Logs not read yet.</p>}
        </WorkspaceCard>
      </>}</TabsContent>
      <TabsContent value="traffic" className="space-y-4">{tab === "traffic" && <TrafficPanel standalone key={selected.id} projectId={selected.id} kind="node" />}</TabsContent>
      <TabsContent value="data" className="space-y-4">{tab === "data" && <NodeDataView controller={c} standalone />}</TabsContent>
      <TabsContent value="settings" className="space-y-4">{tab === "settings" && <>
        {c.accessMode === "trusted-lan" && <NodeAccessView controller={c} />}
        <NodeRuntimeDetails standalone runtime={runtime} plan={plan} buildReview={null} dependencyReview={null} />
        <WorkspaceCard title="Danger zone"><NodeRemoveView controller={c} onRemoved={onRemoved} /></WorkspaceCard>
      </>}</TabsContent>
  </ProjectWorkspace>
}
