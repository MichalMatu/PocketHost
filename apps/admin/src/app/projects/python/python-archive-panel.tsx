import { useState, useRef } from "react"
import { Button } from "@/components/ui/button"
import { WorkspaceCard } from "@/components/project-workspace"
import { ProjectManagementActions } from "../../hosting/project-management-actions"
import { archivePythonProject, type PythonProject, type PythonCatalog } from "./python-project-client"

export function PythonArchivePanel({ project, token, enabled, onBusy, onArchived, onOverview, refreshVersion }: {
  project: PythonProject; token: string; enabled: boolean; onBusy: (busy: boolean) => void
  onArchived: (catalog: PythonCatalog) => void; onOverview?: () => void; refreshVersion: number
}) {
  const [failure, setFailure] = useState<{ version: number; message: string } | null>(null)
  const flight = useRef(false)
  const unprovisioned = project.state === "not-provisioned" && project.activeRelease === null && project.port === null
  const stopped = project.state === "stopped" && project.activeRelease !== null && project.port !== null
  const operationFailed = failure?.version === refreshVersion
  const blocked = !enabled || (!unprovisioned && !stopped) || operationFailed
  const canCheckRuntime = enabled && !operationFailed && onOverview && project.activeRelease !== null &&
    (project.state === "unknown" || project.state === "running")
  const blockedReason = !enabled || operationFailed ? null :
    canCheckRuntime ? 'Open Overview, then choose ' + (project.state === "unknown" ? 'Stop and verify' : 'Stop') +
      '. Archive is available only after the project is confirmed stopped.' :
    blocked ? 'Refresh the project and resolve any release or runtime issue before archiving.' : null
  const run = async () => {
    if (blocked || flight.current) return
    flight.current = true
    onBusy(true)
    try {
      onArchived(await archivePythonProject(project, token))
    } catch (cause) {
      setFailure({ version: refreshVersion, message: cause instanceof Error ? cause.message :
        "Project operation unconfirmed. Refresh the catalog before continuing." })
    }
    finally { flight.current = false; onBusy(false) }
  }
  return <WorkspaceCard title="Project management">
    <ProjectManagementActions name={project.name} archiveTitle="Archive Python project"
      scope={JSON.stringify([project.id, project.name, project.createdAt, project.state, project.candidateRelease, project.activeRelease, project.port, token, refreshVersion])}
      enabled={!blocked} disabledReason={blockedReason}
      onArchive={run} />
    {canCheckRuntime && <Button variant="outline" onClick={onOverview}>Open Overview</Button>}
    {operationFailed && <p role="alert" className="text-sm text-destructive">{failure.message}</p>}
  </WorkspaceCard>
}
