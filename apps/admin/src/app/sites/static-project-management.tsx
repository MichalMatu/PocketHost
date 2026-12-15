import { WorkspaceCard } from "@/components/project-workspace"
import type { FleetSite } from "@/lib/site-fleet-schema"
import { ProjectManagementActions } from "../hosting/project-management-actions"
import { archiveStaticProject, deleteHostingProject, reviewProjectDeletion, reviewStaticArchive, type ProjectDeletionReview } from "../hosting/hosting-lifecycle-client"

export function StaticProjectManagement({ site, scope, enabled, retire }: {
  site: FleetSite; scope: string; enabled: boolean
  retire: (outcome: "archived" | "deleted", job: () => Promise<unknown>) => Promise<void>
}) {
  const target = { kind: "static" as const, id: site.id, name: site.name }
  return <WorkspaceCard title="Project management">
    <ProjectManagementActions<ProjectDeletionReview> name={site.name} archiveTitle="Archive project"
      scope={scope} enabled={enabled}
      reviewArchive={signal => reviewStaticArchive(target, signal)}
      reviewDeletion={signal => reviewProjectDeletion(target, "", signal)}
      onArchive={revision => retire("archived", () => archiveStaticProject(target, revision ?? ""))}
      onDelete={review => retire("deleted", async () => {
        if (await deleteHostingProject(target, review, "") !== "deleted") throw new Error("Unexpected archive outcome")
      })} />
  </WorkspaceCard>
}
