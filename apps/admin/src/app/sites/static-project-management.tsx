import { WorkspaceCard } from "@/components/project-workspace"
import type { FleetSite } from "@/lib/site-fleet-schema"
import { ProjectManagementActions } from "../hosting/project-management-actions"
import { archiveStaticProject, reviewStaticArchive } from "../hosting/hosting-lifecycle-client"

export function StaticProjectManagement({ site, scope, enabled, retire }: {
  site: FleetSite; scope: string; enabled: boolean
  retire: (job: () => Promise<unknown>) => Promise<void>
}) {
  const target = { kind: "static" as const, id: site.id, name: site.name }
  return <WorkspaceCard title="Project management">
    <ProjectManagementActions name={site.name} archiveTitle="Archive project"
      scope={scope} enabled={enabled}
      reviewArchive={signal => reviewStaticArchive(target, signal)}
      onArchive={revision => retire(() => archiveStaticProject(target, revision ?? ""))} />
  </WorkspaceCard>
}
