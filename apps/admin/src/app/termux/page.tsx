import * as React from "react"
import { Link, useSearchParams } from "react-router-dom"
import { WorkspaceNavigation } from "@/components/workspace-navigation"
import { termuxWorkspaceItems } from "@/config/management-workspaces"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { parseObservabilitySnapshot, type ObservabilitySnapshot } from "@/lib/observability-schema"
import { parseH3Tools, type H3Tools } from "@/lib/termux-center-schema"
import { TermuxFileExplorer } from "@/app/termux/full-files"
import { TermuxTerminalPanel } from "@/app/termux/terminal-panel"
import { SSHConnectionsPanel } from "@/app/local-agent/ssh-connections-panel"
import { FullTermuxBackups } from "@/app/termux/system-backups"
import { ProjectRecoveryReadiness } from "@/app/termux/project-recovery-readiness"
import type { NodeProjectController } from "@/app/projects/state/use-node-project-controller"
import { NodeBackupsView } from "@/app/projects/views/node-backups-view"
import { NodeAccessView } from "@/app/projects/views/node-access-view"
import { NodeFeedback } from "@/app/projects/views/node-feedback"
import { AgentApiPanel } from "@/app/termux/agent-panel"
import { PackageManager, WorkspaceBackupActions, ResticActions } from "@/app/termux/admin-actions"

async function getData<T>(endpoint: string, parse: (value: unknown) => T, signal?: AbortSignal): Promise<T> {
  const requestSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(10_000)])
    : AbortSignal.timeout(10_000)
  const response = await fetch(endpoint, {
    method: "GET", cache: "no-store", credentials: "same-origin", signal: requestSignal,
  })
  if (!response.ok) throw new Error("read-unavailable")
  return parse(await response.json() as unknown)
}

export type TermuxSection = "packages" | "files" | "backups" | "terminal" | "agents"

const sectionTitles: Record<TermuxSection, string> = {
  packages: "Packages & Software",
  files: "File Manager",
  backups: "Backups & Recovery",
  terminal: "Terminal",
  agents: "Agents & API",
}

export default function TermuxCenterPage({ section = "packages", nodeBackupsController }: {
  section?: TermuxSection; nodeBackupsController?: NodeProjectController
}) {
  const [search] = useSearchParams()
  const sshView = section === "terminal" && search.get("view") === "ssh"
  const [snapshot, setSnapshot] = React.useState<ObservabilitySnapshot | null>(null)
  const [tools, setTools] = React.useState<H3Tools | null>(null)
  const [reading, setReading] = React.useState(false)
  const [errors, setErrors] = React.useState({ snapshot: false, tools: false })
  const [sectionRefreshToken, setSectionRefreshToken] = React.useState(0)
  const [lastOverviewRead, setLastOverviewRead] = React.useState<number | null>(null)

  const refresh = React.useCallback(async (signal?: AbortSignal) => {
    setReading(true)
    const [observed, optional] = await Promise.allSettled([
      section === "packages"
        ? getData("/api/v1/observability", parseObservabilitySnapshot, signal)
        : Promise.resolve(null),
      (section === "backups" || (section === "terminal" && !sshView))
        ? getData("/api/v1/termux-tools", parseH3Tools, signal)
        : Promise.resolve(null),
    ])
    if (signal?.aborted) return
    if ((observed.status === "fulfilled" && observed.value !== null) ||
        (optional.status === "fulfilled" && optional.value !== null)) setLastOverviewRead(Date.now())
    setSnapshot(previous => observed.status === "fulfilled" ? observed.value : previous)
    setTools(optional.status === "fulfilled" ? optional.value : null)
    setErrors({
      snapshot: observed.status === "rejected",
      tools: optional.status === "rejected",
    })
    setReading(false)
  }, [section, sshView])

  React.useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) return refresh(controller.signal)
    })
    return () => controller.abort()
  }, [refresh])

  const restic = tools?.tools.find(item => item.id === "restic")

  const sourceStatus = <p role="status" className="text-xs text-muted-foreground">
    Observability: {reading ? "Loading…" : errors.snapshot ? "Unavailable · retry" :
      lastOverviewRead === null ? "Not checked" : "Ready"}
    {lastOverviewRead !== null && !reading &&
      <span> · last successful read {new Date(lastOverviewRead).toLocaleTimeString()}</span>}
  </p>
  return (
    <StandardPageLayout title={sectionTitles[section]} refreshDisabled={reading || nodeBackupsController?.busy}
      onRefresh={() => {
        if (nodeBackupsController) {
          nodeBackupsController.action(async () => {
            try { await nodeBackupsController.refresh() }
            finally { setSectionRefreshToken(value => value + 1); await refresh() }
          })
        } else { setSectionRefreshToken(value => value + 1); void refresh() }
      }}>
          {section !== "agents" && <WorkspaceNavigation label="Termux sections" items={termuxWorkspaceItems} active={"/" + section} />}
          {section === "packages" && <>
            <Card>
              <CardHeader>
                <CardTitle><h2>Software inventory and catalog</h2></CardTitle>
                <CardAction><Link to="/settings/network" className={buttonVariants({ variant: "outline" })}>LAN only · no login</Link></CardAction>
                <CardDescription>
                  {snapshot ? "Node.js " + snapshot.host.runtime.nodeVersion + " · " + snapshot.host.runtime.architecture +
                    (errors.snapshot ? " · last known sample" : "") : reading ? "Checking Node.js runtime…" : "Node.js runtime unavailable"}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {sourceStatus}
                <PackageManager summary={snapshot?.packages} summaryError={errors.snapshot}
                  refreshToken={sectionRefreshToken} onChanged={() => void refresh()} />
              </CardContent>
            </Card>
          </>}

          {section === "files" && <>
            <Card>
              <CardContent className="space-y-4 pt-4">
                <TermuxFileExplorer refreshToken={sectionRefreshToken} />
              </CardContent>
            </Card>
          </>}

          {section === "backups" && <>
            <ProjectRecoveryReadiness refreshToken={sectionRefreshToken} />
            {nodeBackupsController && <>
              <NodeAccessView controller={nodeBackupsController} showTrusted={false} />
              <NodeBackupsView controller={nodeBackupsController} standalone autoInspect refreshVersion={sectionRefreshToken}
                feedback={<NodeFeedback controller={nodeBackupsController} showDiagnostics={false} />} />
            </>}
            <WorkspaceBackupActions refreshToken={sectionRefreshToken} />
            <ResticActions detected={restic?.state === "detected"} detectionPending={reading || !tools && !errors.tools} detectionError={errors.tools || restic?.state === "unavailable"} refreshToken={sectionRefreshToken} />
            <FullTermuxBackups detected={restic?.state === "detected"} detectionPending={reading || !tools && !errors.tools} detectionError={errors.tools || restic?.state === "unavailable"} refreshToken={sectionRefreshToken} />
          </>}
          {section === "terminal" && <>
            <WorkspaceNavigation label="Terminal mode" active={sshView ? "/terminal?view=ssh" : "/terminal"}
              items={[{ label: "Local shell", to: "/terminal" }, { label: "SSH connections", to: "/terminal?view=ssh" }]} />
            <p className="text-xs text-muted-foreground">Switching views can disconnect the single-client terminal.</p>
            {sshView ? <SSHConnectionsPanel refreshToken={sectionRefreshToken} /> : <TermuxTerminalPanel
              detected={tools ? tools.tools.some(item => item.id === "ttyd" && item.state === "detected") : undefined}
              detectionError={errors.tools} refreshToken={sectionRefreshToken} />}
          </>}
          {section === "agents" && <>
            <AgentApiPanel refreshToken={sectionRefreshToken} />
          </>}
    </StandardPageLayout>
  )
}
