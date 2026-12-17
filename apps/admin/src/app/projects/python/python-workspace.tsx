import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ProjectWorkspace, ProjectWorkspacePanel, WorkspaceCard } from "@/components/project-workspace"
import { PythonSourceReview } from "./python-source-review"
import { PythonDeploymentPanel } from "./python-deployment-panel"
import { PythonBackupPanel } from "./python-backup-panel"
import { ProjectBackupsPanel } from "../../hosting/project-backups-panel"
import { HostingRecoveryPanel } from "../../hosting/hosting-recovery-panel"
import { StaticPublicAccessPanel } from "../../sites/static-public-access-panel"
import { PythonArchivePanel } from "./python-archive-panel"
import { PythonRuntimeActions } from "./python-runtime-actions"
import { PythonUnitLogs } from "./python-unit-logs"
import { TrafficPanel } from "@/components/traffic-panel"
import { SiteProcessSummary } from "@/app/sites/site-card-details"
import { shortRelease } from "../node-project-display"
import type { PythonCatalog, PythonProject, PythonSourceSelection } from "./python-project-client"

const tabs = [
  ["overview", "Overview"], ["source", "Source"], ["deployment", "Deployments"], ["logs", "Logs"], ["traffic", "Traffic"], ["public-access", "Public access"], ["backups", "Backups"], ["settings", "Settings"],
] as const

export function pythonProjectPath(id: string, tab: string) {
  return "/projects?runtime=python&project=" + encodeURIComponent(id) + "&tab=" + encodeURIComponent(tab)
}

export function pythonWorkspaceTab(value: string | null, project: PythonProject) {
  if (tabs.some(([key]) => key === value)) return value!
  return project.state === "not-provisioned" ? project.candidateRelease ? "deployment" : "source" : "overview"
}

export function pythonStatus(project: PythonProject) {
  return project.state === "not-provisioned" ? project.candidateRelease ? "Source ready" : "Draft"
    : project.state === "running" ? "Running" : project.state === "stopped" ? "Stopped" : "Unknown"
}

export function PythonWorkspace({ project, token, selection, tab, enabled, busy, refreshVersion, onTab, onArchived, onBusy, onChanged, error }: {
  project: PythonProject; token: string; selection: PythonSourceSelection | null; tab: string
  enabled: boolean; busy: boolean; refreshVersion: number; onTab: (tab: string) => void; onArchived: (catalog: PythonCatalog) => void
  onBusy: (busy: boolean) => void; onChanged: (catalog: PythonCatalog) => void; error?: string
}) {
  const [uncertainAt, setUncertainAt] = useState<number | null>(null)
  const [runtimeBusy, setRuntimeBusy] = useState(false)
  const [backupBusy, setBackupBusy] = useState(false)
  const uncertain = uncertainAt === refreshVersion
  const available = enabled && !busy && !uncertain
  const onUncertain = () => setUncertainAt(refreshVersion)
  const runtimeActions = (stopOnly = false) => <PythonRuntimeActions project={project} token={token}
    enabled={available} refreshVersion={refreshVersion} onBusy={value => { setRuntimeBusy(value); onBusy(value) }} onChanged={onChanged}
    onUncertain={onUncertain} stopOnly={stopOnly} />
  return <ProjectWorkspace label="Application sections" tabs={tabs} value={tab} disabled={busy}
    onTab={value => { if (!busy) onTab(value) }}
    summary={<WorkspaceCard title={project.name}>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground" aria-label="Python runtime summary">
        <Badge variant={project.state === "unknown" ? "destructive" : project.state === "running" ? "secondary" : "outline"}>{pythonStatus(project)}</Badge>
        <span>Port: {project.port ?? "Not assigned"}</span>
        {project.activeRelease && project.candidateRelease && project.candidateRelease !== project.activeRelease && <span>Update pending</span>}
      </div>
      {project.activeRelease && tab !== "settings" && runtimeActions()}
      {uncertain && <p role="alert" className="text-sm text-destructive">Operation could not be confirmed. Refresh and inspect the host before retrying.</p>}
    </WorkspaceCard>}>
    <ProjectWorkspacePanel value="overview">
      {tab === "overview" && project.state === "not-provisioned" ? <WorkspaceCard title="Complete application setup">
        <p className="text-sm text-muted-foreground">{project.candidateRelease ? "The source is staged. Prepare and deploy the application." : "This draft is saved. Select source and review its configuration to continue."}</p>
        <Button disabled={busy || !enabled} onClick={() => onTab(project.candidateRelease ? "deployment" : "source")}>
          {project.candidateRelease ? "Continue deployment" : "Add source"}
        </Button>
      </WorkspaceCard> : tab === "overview" && <>
        <SiteProcessSummary site={{ state: project.state === "running" ? "running" : project.state === "stopped" ? "stopped" : "unknown",
          activeRelease: project.activeRelease, pid: project.metrics?.pid ?? null,
          startTicks: project.metrics?.startTicks ?? null, memoryBytes: project.metrics?.memoryBytes ?? null,
          uptimeSeconds: project.metrics?.uptimeSeconds ?? null }}
          details={[
            { label: "Runtime environment", value: "Python" },
            ...(project.metrics ? [{ label: "Measurement scope", value: "Foreground session leader (not total guest or application memory)" }] : []),
            { label: "Candidate release", value: shortRelease(project.candidateRelease), title: project.candidateRelease ?? undefined },
            { label: "Rollback target", value: shortRelease(project.previousGoodRelease), title: project.previousGoodRelease ?? undefined },
          ]} />
        {(!project.candidateRelease || project.candidateRelease !== project.activeRelease) && <WorkspaceCard title="Deployment preparation">
          <Button disabled={busy || !enabled} onClick={() => onTab(project.candidateRelease ? "deployment" : "source")}>
            {project.candidateRelease ? "Open deployments" : "Add source"}
          </Button>
        </WorkspaceCard>}
      </>}
    </ProjectWorkspacePanel>
    <ProjectWorkspacePanel value="source">{tab === "source" &&
      <PythonSourceReview key={project.id + ":" + project.candidateRelease} initial={selection} token={token}
        project={project} onStaged={(next, started) => { onChanged(next); onTab(started ? "overview" : "deployment") }}
        onBusy={onBusy} enabled={available} onUncertain={onUncertain} refreshVersion={refreshVersion} />}
    </ProjectWorkspacePanel>
    <ProjectWorkspacePanel value="deployment">{tab === "deployment" &&
      <PythonDeploymentPanel key={project.id} project={project} token={token} enabled={available}
        refreshVersion={refreshVersion} onBusy={onBusy} onChanged={onChanged} onUncertain={onUncertain}
        onSource={() => onTab("source")} onStarted={() => onTab("overview")} />}
    </ProjectWorkspacePanel>
    <ProjectWorkspacePanel value="logs">{tab === "logs" &&
      <PythonUnitLogs project={project} token={token} enabled={available} refreshVersion={refreshVersion} />}
    </ProjectWorkspacePanel>
    <ProjectWorkspacePanel value="traffic">{tab === "traffic" &&
      <TrafficPanel projectId={project.id} kind="python" standalone refreshVersion={refreshVersion} />}
    </ProjectWorkspacePanel>
    <ProjectWorkspacePanel value="public-access">{tab === "public-access" &&
      <StaticPublicAccessPanel kind="python" siteId={project.id} siteName={project.name} running={project.state === "running"}
        disabled={!available || runtimeBusy} refreshToken={refreshVersion} pythonToken={token} />}
    </ProjectWorkspacePanel>
    <ProjectWorkspacePanel value="backups">{tab === "backups" && <>
      <ProjectBackupsPanel target={{ kind: "python", id: project.id,
        captureAllowed: project.state === "stopped" || project.state === "not-provisioned" }}
        disabled={!available || runtimeBusy} refreshVersion={refreshVersion}
        onBusy={value => { setBackupBusy(value); onBusy(value) }} />
      <PythonBackupPanel key={project.id} project={project} token={token} enabled={enabled && !uncertain && !runtimeBusy}
        blocked={backupBusy} refreshVersion={refreshVersion} onBusy={onBusy} />
    </>}
    </ProjectWorkspacePanel>
    <ProjectWorkspacePanel value="settings">{tab === "settings" && <>
      <HostingRecoveryPanel key={project.id} kind="python" id={project.id} token={token}
        readable={enabled} enabled={available} refreshVersion={refreshVersion}
        runtimeRevision={JSON.stringify([project.state, project.activeRelease])} onBusy={onBusy} />
      <PythonArchivePanel project={project} token={token} enabled={available}
        onBusy={onBusy} onArchived={onArchived} stopAction={runtimeActions(true)} refreshVersion={refreshVersion} />
    </>}
    </ProjectWorkspacePanel>
  </ProjectWorkspace>
}
