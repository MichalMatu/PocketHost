import { WorkspaceCard } from "@/components/project-workspace"
import type { FleetSite } from "@/lib/site-fleet-schema"
import { archiveBlockedHint, ProjectManagementActions } from "../hosting/project-management-actions"
import { archiveStaticProject, reviewStaticArchive } from "../hosting/hosting-lifecycle-client"

export function StaticProjectManagement({ site, scope, enabled, uncertain, checking, retire }: {
  site: FleetSite; scope: string; enabled: boolean; uncertain: boolean; checking: boolean
  retire: (job: () => Promise<unknown>) => Promise<void>
}) {
  const target = { kind: "static" as const, id: site.id, name: site.name }
  return <WorkspaceCard title="Project management">
    <ProjectManagementActions name={site.name} archiveTitle="Archive project"
      scope={scope} enabled={enabled} disabledReason={checking ? null : archiveBlockedHint(uncertain ? null : site.state)}
      reviewArchive={signal => reviewStaticArchive(target, signal)}
      onArchive={revision => retire(() => archiveStaticProject(target, revision ?? ""))} />
  </WorkspaceCard>
}
