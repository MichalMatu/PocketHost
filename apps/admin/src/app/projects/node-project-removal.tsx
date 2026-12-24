import { archiveBlockedHint, ProjectManagementActions } from "../hosting/project-management-actions"
import type { Project, RuntimeState } from "./node-project-client"

export function NodeProjectRemoval({ project, runtime, disabled, token, onRemove, standalone = false }: {
  project: Project; runtime: RuntimeState | null; disabled: boolean; token: string
  onRemove: () => void; standalone?: boolean
}) {
  const stopped = runtime?.desired === "stopped" &&
    (runtime.state === "stopped" || runtime.state === "not-provisioned")
  return <ProjectManagementActions name={project.name} archiveTitle="Archive Node project"
    scope={JSON.stringify([project.id, project.name, project.deploymentCount, project.candidateRelease, runtime, token])}
    enabled={!disabled && stopped} standalone={standalone}
    disabledReason={disabled ? null : archiveBlockedHint(runtime?.state ?? null)}
    onArchive={onRemove} />
}
