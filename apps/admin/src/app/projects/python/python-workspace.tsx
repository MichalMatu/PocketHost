import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ProjectBack, ProjectWorkspace, ProjectWorkspacePanel, WorkspaceCard } from "@/components/project-workspace"
import { PythonSourceReview } from "./python-source-review"
import { PythonDeploymentPanel } from "./python-deployment-panel"
import { PythonBackupPanel } from "./python-backup-panel"
import type { PythonCatalog, PythonProject, PythonSourceSelection } from "./python-project-client"

const tabs = [
  ["overview", "Overview"], ["source", "Source"], ["deployment", "Deployments"], ["backups", "Backups"],
] as const

export function pythonProjectPath(id: string, tab: string) {
  return "/projects?runtime=python&project=" + encodeURIComponent(id) + "&tab=" + encodeURIComponent(tab)
}

export function pythonWorkspaceTab(value: string | null, hasSelection: boolean) {
  return tabs.some(([key]) => key === value) ? value! : hasSelection ? "source" : "overview"
}

export function pythonStatus(project: PythonProject) {
  return project.state === "not-provisioned" ? project.candidateRelease ? "Source ready" : "No source"
    : project.state === "running" ? "Running" : project.state === "stopped" ? "Stopped" : "Unknown"
}

export function PythonWorkspace({ project, token, selection, tab, enabled, busy, refreshVersion, onTab, onBack, onBusy, onChanged }: {
  project: PythonProject; token: string; selection: PythonSourceSelection | null; tab: string
  enabled: boolean; busy: boolean; refreshVersion: number; onTab: (tab: string) => void; onBack: () => void
  onBusy: (busy: boolean) => void; onChanged: (catalog: PythonCatalog) => void
}) {
  return <ProjectWorkspace label="Application sections" tabs={tabs} value={tab} disabled={busy}
    onTab={value => { if (!busy) onTab(value) }}
    summary={<WorkspaceCard title={project.name} action={<ProjectBack label="Applications" disabled={busy} onBack={onBack} />}>
      <Badge variant={project.state === "unknown" ? "destructive" : project.state === "running" ? "secondary" : "outline"}>{pythonStatus(project)}</Badge>
    </WorkspaceCard>}>
    <ProjectWorkspacePanel value="overview">
      {tab === "overview" && <WorkspaceCard title="Application overview">
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="text-muted-foreground">Runtime environment</dt><dd>Python</dd></div>
          <div><dt className="text-muted-foreground">Reserved port</dt><dd>{project.port ?? "Not reserved"}</dd></div>
          <div><dt className="text-muted-foreground">Active release</dt><dd className="break-all">{project.activeRelease ?? "None"}</dd></div>
          <div><dt className="text-muted-foreground">Candidate</dt><dd className="break-all">{project.candidateRelease ?? "None"}</dd></div>
        </dl>
        <Button disabled={busy || !enabled} onClick={() => onTab(project.candidateRelease ? "deployment" : "source")}>
          {project.candidateRelease ? "Open deployments" : "Add source"}
        </Button>
      </WorkspaceCard>}
    </ProjectWorkspacePanel>
    <ProjectWorkspacePanel value="source">{tab === "source" &&
      <PythonSourceReview key={project.id + ":" + project.candidateRelease} initial={selection} token={token}
        project={project} onStaged={onChanged} onBusy={onBusy} enabled={enabled && !busy} />}
    </ProjectWorkspacePanel>
    <ProjectWorkspacePanel value="deployment">{tab === "deployment" &&
      <PythonDeploymentPanel key={project.id} project={project} token={token} enabled={enabled}
        refreshVersion={refreshVersion} onBusy={onBusy} onChanged={onChanged} />}
    </ProjectWorkspacePanel>
    <ProjectWorkspacePanel value="backups">{tab === "backups" &&
      <PythonBackupPanel key={project.id} project={project} token={token} enabled={enabled}
        refreshVersion={refreshVersion} onBusy={onBusy} />}
    </ProjectWorkspacePanel>
  </ProjectWorkspace>
}
