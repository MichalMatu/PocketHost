import { WorkspaceNavigation } from "@/components/workspace-navigation"
import { termuxWorkspaceItems } from "@/config/management-workspaces"

export function TermuxDiagnosticsNavigation({ active }: { active: "runit" | "processes" }) {
  return <WorkspaceNavigation label="Termux sections" items={termuxWorkspaceItems}
    active={active === "runit" ? "/termux/diagnostics" : "/termux/diagnostics/processes"} />
}
