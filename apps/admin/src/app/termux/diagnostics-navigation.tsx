import { WorkspaceNavigation } from "@/components/workspace-navigation"
import { termuxWorkspaceItems } from "@/config/management-workspaces"

const sections = [
  { label: "Services", to: "/termux/diagnostics" },
  { label: "Processes", to: "/termux/diagnostics/processes" },
] as const

export function TermuxDiagnosticsNavigation({ active }: { active: "services" | "processes" }) {
  return <>
    <WorkspaceNavigation label="Termux sections" items={termuxWorkspaceItems} active="/termux/diagnostics" />
    <WorkspaceNavigation label="Diagnostics sections" items={sections} active={active === "services" ? sections[0].to : sections[1].to} />
  </>
}
