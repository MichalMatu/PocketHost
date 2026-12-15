import { ProjectManagementActions } from "../hosting/project-management-actions"
import { reviewProjectDeletion, type ProjectDeletionReview } from "../hosting/hosting-lifecycle-client"
import type { Project, RuntimeState } from "./node-project-client"

export function NodeProjectRemoval({ project, runtime, disabled, token, onRemove, onDelete, standalone = false }: {
  project: Project; runtime: RuntimeState | null; disabled: boolean; token: string
  onRemove: () => void; onDelete: (review: ProjectDeletionReview) => void; standalone?: boolean
}) {
  const stopped = runtime?.desired === "stopped" &&
    (runtime.state === "stopped" || runtime.state === "not-provisioned")
  return <ProjectManagementActions name={project.name} archiveTitle="Archive Node project"
    scope={JSON.stringify([project.id, project.name, project.deploymentCount, project.candidateRelease, runtime, token])}
    enabled={!disabled && stopped} standalone={standalone}
    reviewDeletion={signal => reviewProjectDeletion({ kind: "node", id: project.id, name: project.name }, token, signal)}
    onArchive={onRemove} onDelete={onDelete} />
}
