import { WorkspaceNavigation } from "@/components/workspace-navigation"
import { termuxWorkspaceItems } from "@/config/management-workspaces"

const sections = [
  { label: "Services", to: "/termux/diagnostics" },
  { label: "Processes", to: "/termux/diagnostics/processes" },
] as const

export function TermuxDiagnosticsNavigation() {
  return <WorkspaceNavigation label="Termux sections" items={termuxWorkspaceItems} active="/termux/diagnostics" />
}

/** Render only inside the selected Diagnostics content card, never beside the workspace bar. */
export function DiagnosticsSectionNavigation({ active }: { active: "services" | "processes" }) {
  return <WorkspaceNavigation label="Diagnostics sections" items={sections} active={active === "services" ? sections[0].to : sections[1].to} />
}
