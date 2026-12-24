import * as React from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { usePanelAuth } from "@/app/security/panel-auth-client"
import { WorkspaceNavigation } from "@/components/workspace-navigation"
import { termuxWorkspaceItems } from "@/config/management-workspaces"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { Card, CardContent } from "@/components/ui/card"
import { parseObservabilitySnapshot, type ObservabilitySnapshot } from "@/lib/observability-schema"
import { parseH3Tools, type H3Tools } from "@/lib/termux-center-schema"
import { TermuxFileExplorer } from "@/app/termux/full-files"
import { SSHConnectionsPanel } from "@/app/local-agent/ssh-connections-panel"
import { ArchivedProjects } from "../hosting/archived-projects"
import { ProjectBackupsPanel } from "../hosting/project-backups-panel"
import { FullTermuxBackups } from "@/app/termux/system-backups"
import type { NodeProjectController } from "@/app/projects/state/use-node-project-controller"
import { NodeBackupsView } from "@/app/projects/views/node-backups-view"
import { NodeAccessView } from "@/app/projects/views/node-access-view"
import { NodeFeedback } from "@/app/projects/views/node-feedback"
import { PackageManager, WorkspaceBackupActions, ResticActions } from "@/app/termux/admin-actions"
import { CapabilityCatalog } from "./capability-catalog"
import { parseCapabilityReport, type CapabilityReport } from "./capability-schema"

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

export type TermuxSection = "packages" | "files" | "archives" | "project-backups" | "backups" | "terminal"

const sectionTitles: Record<TermuxSection, string> = {
  packages: "Packages & Software",
  files: "File Manager",
  archives: "Archives",
  "project-backups": "Project backups",
  backups: "System backups",
  terminal: "Terminal",
}

export default function TermuxCenterPage({ section = "packages", nodeBackupsController }: {
  section?: TermuxSection; nodeBackupsController?: NodeProjectController
}) {
  const status = usePanelAuth()?.status
  const localHostOnly = status != null && "entry" in status && status.entry === "remote"
  const [search] = useSearchParams()
  const navigate = useNavigate()
  const [snapshot, setSnapshot] = React.useState<ObservabilitySnapshot | null>(null)
  const [tools, setTools] = React.useState<H3Tools | null>(null)
  const [capabilities, setCapabilities] = React.useState<CapabilityReport | null>(null)
  const [reading, setReading] = React.useState(section === "packages")
  const [errors, setErrors] = React.useState({ snapshot: false, tools: false, capabilities: false })
  const [sectionRefreshToken, setSectionRefreshToken] = React.useState(0)
  const [archiveBusy, setArchiveBusy] = React.useState(false)
  const [backupBusy, setBackupBusy] = React.useState(false)

  const refresh = React.useCallback(async (signal?: AbortSignal) => {
    if (section !== "packages" && section !== "backups" && section !== "terminal") return
    setReading(true)
    const [observed, optional, catalog] = await Promise.allSettled([
      section === "packages"
        ? getData("/api/v1/observability", parseObservabilitySnapshot, signal)
        : Promise.resolve(null),
      (section === "backups" || section === "terminal")
        ? getData("/api/v1/termux-tools", parseH3Tools, signal)
        : Promise.resolve(null),
      section === "packages"
        ? getData("/api/v1/termux-admin?mode=capability-catalog", parseCapabilityReport, signal)
        : Promise.resolve(null),
    ])
    if (signal?.aborted) return
    setSnapshot(previous => observed.status === "fulfilled" ? observed.value : previous)
    setTools(optional.status === "fulfilled" ? optional.value : null)
    setCapabilities(previous => catalog.status === "fulfilled" ? catalog.value : previous)
    setErrors({
      snapshot: observed.status === "rejected",
      tools: optional.status === "rejected",
      capabilities: catalog.status === "rejected",
    })
    setReading(false)
  }, [section])

  React.useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) return refresh(controller.signal)
    })
    return () => controller.abort()
  }, [refresh])

  const restic = tools?.tools.find(item => item.id === "restic")

  return (
    <StandardPageLayout title={sectionTitles[section]} refreshDisabled={reading || nodeBackupsController?.busy || archiveBusy || backupBusy} refreshPending={reading || nodeBackupsController?.catalogReading}
      onRefresh={() => {
        if (nodeBackupsController) {
          nodeBackupsController.action(async () => {
            try { await nodeBackupsController.refresh() }
            finally { setSectionRefreshToken(value => value + 1); await refresh() }
          })
        } else { setSectionRefreshToken(value => value + 1); void refresh() }
      }}>
          <WorkspaceNavigation label="Termux sections" items={termuxWorkspaceItems} active={"/" + section} />
          {section === "packages" && <>
            <Card>
              <CardContent className="space-y-3 pt-4">
                <PackageManager key={search.get("install") === "ttyd" ? "ttyd" : "inventory"}
                  initialPackage={search.get("install") === "ttyd" ? "ttyd" : undefined} summary={snapshot?.packages} summaryError={errors.snapshot} summaryLoading={reading}
                  refreshToken={sectionRefreshToken} onChanged={() => void refresh()} />
              </CardContent>
            </Card>
            <CapabilityCatalog report={capabilities} reading={reading} failed={errors.capabilities} />
          </>}

          {section === "files" && <>
            <Card>
              <CardContent className="space-y-4 pt-4">
                {localHostOnly
                  ? <p role="status" className="text-sm text-muted-foreground">Browse raw device files on the local panel.</p>
                  : <TermuxFileExplorer refreshToken={sectionRefreshToken} />}
              </CardContent>
            </Card>
          </>}

          {section === "archives" && <ArchivedProjects refreshVersion={sectionRefreshToken} linkedProjectId={search.get("project")} disabled={reading} onBusy={setArchiveBusy} />}
          {section === "backups" && <>
            <div className="grid gap-4 xl:grid-cols-2">
              <WorkspaceBackupActions refreshToken={sectionRefreshToken} />
              <ResticActions detected={restic?.state === "detected"} detectionPending={reading || !tools && !errors.tools} detectionError={errors.tools || restic?.state === "unavailable"} refreshToken={sectionRefreshToken} />
            </div>
            <FullTermuxBackups detected={restic?.state === "detected"} detectionPending={reading || !tools && !errors.tools} detectionError={errors.tools || restic?.state === "unavailable"} refreshToken={sectionRefreshToken} />
          </>}
          {section === "project-backups" && nodeBackupsController && <>
              <NodeAccessView controller={nodeBackupsController} showTrusted={false} />
              <ProjectBackupsPanel refreshVersion={sectionRefreshToken} disabled={nodeBackupsController.busy} onBusy={setBackupBusy} />
              <NodeBackupsView controller={backupBusy ? { ...nodeBackupsController, busy: true } : nodeBackupsController} standalone autoInspect refreshVersion={sectionRefreshToken}
                feedback={<NodeFeedback controller={nodeBackupsController} showDiagnostics={false} />} />
          </>}
          {section === "terminal" && <>
            {localHostOnly
              ? <Card><CardContent className="pt-4">
                <p role="status" className="text-sm text-muted-foreground">Open the raw terminal on the local panel.</p>
              </CardContent></Card>
              : <SSHConnectionsPanel
                detected={tools ? tools.tools.some(item => item.id === "ttyd" && item.state === "detected") : undefined}
                detectionError={errors.tools} refreshToken={sectionRefreshToken} onInstall={() => void navigate("/packages?install=ttyd")} />}
          </>}
    </StandardPageLayout>
  )
}
