import { WorkspaceNavigation } from "@/components/workspace-navigation"
import { diagnosticServices } from "@/config/service-workspaces"

const items = [
  { label: "Runit", to: "/services/runit" },
  ...diagnosticServices.map(item => ({ label: item.title, to: item.url })),
  { label: "Android boot", to: "/settings/platform" },
]

export function ServiceNavigation({ active }: { active: string }) {
  return <WorkspaceNavigation label="Service sections" items={items} active={active} />
}
