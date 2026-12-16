import { useState, useRef } from "react"
import { WorkspaceCard } from "@/components/project-workspace"
import { ProjectManagementActions } from "../../hosting/project-management-actions"
import { deleteHostingProject, reviewProjectDeletion, type ProjectDeletionReview } from "../../hosting/hosting-lifecycle-client"
import { useHostingToast } from "../../use-hosting-toast"
import { archivePythonProject, readPythonCatalog, type PythonProject, type PythonCatalog } from "./python-project-client"

export function PythonArchivePanel({ project, token, enabled, onBusy, onArchived, refreshVersion }: {
  project: PythonProject; token: string; enabled: boolean; onBusy: (busy: boolean) => void
  onArchived: (catalog: PythonCatalog) => void; refreshVersion: number
}) {
  const [failure, setFailure] = useState<{ version: number; message: string } | null>(null)
  const flight = useRef(false)
  const notify = useHostingToast("success")
  const unprovisioned = project.state === "not-provisioned" && project.activeRelease === null && project.port === null
  const stopped = project.state === "stopped" && project.activeRelease !== null && project.port !== null
  const operationFailed = failure?.version === refreshVersion
  const blocked = !enabled || (!unprovisioned && !stopped) || operationFailed
  const target = { kind: "python" as const, id: project.id, name: project.name }
  const run = async (deletion?: ProjectDeletionReview) => {
    if (blocked || flight.current) return
    flight.current = true
    onBusy(true)
    try {
      if (!deletion) { onArchived(await archivePythonProject(project, token)); return }
      const result = await deleteHostingProject(target, deletion, token)
      const catalog = await readPythonCatalog(token)
      if (catalog.projects.some(row => row.id === project.id)) throw new Error("Project still in catalog")
      notify(result === "deleted" ? "Project permanently deleted." : "Project archived, not deleted. Review the archive before continuing.")
      onArchived(catalog)
    } catch (cause) {
      setFailure({ version: refreshVersion, message: cause instanceof Error ? cause.message :
        "Project operation unconfirmed. Refresh the catalog before continuing." })
    }
    finally { flight.current = false; onBusy(false) }
  }
  return <WorkspaceCard title="Project management">
    <ProjectManagementActions<ProjectDeletionReview> name={project.name} archiveTitle="Archive Python project"
      scope={JSON.stringify([project.id, project.name, project.createdAt, project.state, project.candidateRelease, project.activeRelease, project.port, token, refreshVersion])}
      enabled={!blocked} disabledReason={operationFailed ? null : undefined}
      reviewDeletion={signal => reviewProjectDeletion(target, token, signal)}
      onArchive={() => run()} onDelete={run} />
    {operationFailed && <p role="alert" className="text-sm text-destructive">{failure.message}</p>}
  </WorkspaceCard>
}
