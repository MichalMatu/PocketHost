import { SiteRuntimeSummary, SiteActiveAssetsCard } from "./site-detail-cards"
import { type HostingHeadingRef } from "@/app/hosting/use-hosting-route-focus"
import { useHostingToast } from "../use-hosting-toast"
import { usePageReadRegistration } from "@/contexts/page-read-context"
import * as React from "react"
import { FolderOpen, History } from "lucide-react"

import { RefreshStatus } from "@/components/refresh-status"
import { HostingLoading } from "@/components/hosting-loading"
import { TrafficPanel } from "@/components/traffic-panel"
import { type SiteTab } from "./site-route"
import { ProjectWorkspace, ProjectWorkspacePanel, WorkspaceCard } from "@/components/project-workspace"
import { StaticProjectManagement } from "./static-project-management"
import { HostingRecoveryPanel } from "../hosting/hosting-recovery-panel"
import { OperationRecovery } from "../hosting/operation-recovery"
import { ProjectBackupsPanel } from "../hosting/project-backups-panel"
import { StaticPublicAccessPanel } from "./static-public-access-panel"
import { useActionConfirmation } from "@/components/action-confirmation"
import { SiteProcessSummary, SiteVersionHistory, SiteDeploymentHistory } from "./site-card-details"
import { useSiteVersions } from "./use-site-versions"
import { useSiteAssets } from "./use-site-assets"
import { useSiteHtmlEditor } from "./use-site-html-editor"
import { useSiteReleaseImport } from "./use-site-release-import"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { SiteQuickHtml } from "./site-quick-html"
import { SiteConfigurationCard } from "./site-configuration-card"
import { ProjectLogOutput } from "@/components/project-log-output"
import { StaticGitHubRelease } from "./static-github-release"
import { SiteReleaseImportCard } from "./site-release-import-card"
import { localEventTime, shortRelease } from "../projects/node-project-display"
import { parseFleetHealth, parseFleetLogs, type FleetRelease, type FleetSite } from "@/lib/site-fleet-schema"
import { endpoint, readSignal, mutate, siteAddress, verifySiteMutation, StaticSiteInputRejected, StaticPublicationConflict } from "./site-client"

export function SiteDetailPanel({ site, tab, onTab, onChange, onRemoved, feedback, refreshVersion = 0, inventoryLoading = false, onBackupBusy, onCheck, headingRef, setup, onCompleteSetup }: {
  headingRef?: HostingHeadingRef; onCheck?: () => void; setup?: boolean; onCompleteSetup?: () => void
  site: FleetSite; tab?: SiteTab; onTab?: (tab: SiteTab) => void
  feedback?: React.ReactNode; refreshVersion?: number; inventoryLoading?: boolean; onBackupBusy?: (busy: boolean) => void
  onChange: (removedId?: string) => Promise<void>; onRemoved: (name: string) => void
}) {
  const [busy, setBusy] = React.useState(false)
  const [backupBusy, setBackupBusy] = React.useState(false)
  const filesHeadingRef = React.useRef<HTMLSpanElement>(null)
  const focusFiles = React.useRef(false)
  React.useEffect(() => {
    if (tab === "Files" && focusFiles.current) {
      focusFiles.current = false
      filesHeadingRef.current?.focus()
    }
  }, [tab])
  // Guard duplicate events before commit.
  const operationInFlight = React.useRef(false)
  const [outcomeUnknown, setOutcomeUnknown] = React.useState(false)
  const readEpoch = React.useRef(0)
  const [error, setError] = React.useState<string | null>(null)
  const setMessage = useHostingToast("success")
  const [health, setHealth] = React.useState<boolean | "error" | null>(null)
  const [verifying, setVerifying] = React.useState(false)
  const [logSnapshot, setLogSnapshot] = React.useState<{ site: FleetSite; lines: string[] | null } | null>(null)
  const currentLogs = logSnapshot?.site === site ? logSnapshot : null
  const activation = site.activeRelease && site.history.find(event =>
    event.to === site.activeRelease && event.action !== "prune" && Number.isFinite(Date.parse(event.at)))
  const registerRead = usePageReadRegistration()
  React.useEffect(() => {
    readEpoch.current += 1
    const revision = readEpoch.current
    // Immediately invalidate stale response identities; reset displayed
    // runtime observations after commit rather than in the effect body.
    void Promise.resolve().then(() => {
      if (revision !== readEpoch.current) return
      setOutcomeUnknown(false)
      setError(null)
      setHealth(null)
    })
    return () => { readEpoch.current += 1 }
  }, [site])
  const { versions, versionsLoading, toggleVersions } = useSiteVersions(site, readEpoch, setError, busy)
  const { assets, assetsLoading, toggleAssets, resetAssets } =
    useSiteAssets(site, setError, busy)
  const { html, setHtml, htmlLoading, editorRelease, editorVisible, editorReady,
    toggleHtmlEditor, closeHtmlEditor } = useSiteHtmlEditor(site, readEpoch, busy, setError)
  const confirmation = useActionConfirmation(
    JSON.stringify([site.id, site.name, site.state, site.activeRelease, site.previousRelease,
      site.pid, site.startTicks, site.releases, site.canRollback, site.fileCount, tab,
      versions, versionsLoading, html, editorReady]),
    !busy && !outcomeUnknown && !inventoryLoading && site.state !== "unknown",
  )
  const versionAction = async (release: FleetRelease, action: "restore" | "prune") => {
    if (site.state === "unknown" || busy || outcomeUnknown || inventoryLoading || versionsLoading || !versions?.some(item => item.id === release.id)) return
    const verb = action === "restore" ? "Restore this archived version" : "Permanently delete this archived version"
    if (!await confirmation.confirm({
      title: action === "restore" ? "Restore version" : "Delete archived version",
      description: verb + " (" + release.id + ") of " + site.name + "?",
      confirmLabel: action === "restore" ? "Restore" : "Delete",
      destructive: action === "prune",
    })) return
    void execute(
      () => mutate(endpoint + "/" + site.id + "/releases/" + release.id + "/" + action,
        action === "restore" ? "POST" : "DELETE"),
      action === "restore" ? "Selected release restored. You can still use one-step Rollback." : "Archived release permanently removed.", true,
      observed => action === "restore"
        ? observed.activeRelease === release.id
        : observed.releases === site.releases - 1 && observed.activeRelease === site.activeRelease,
    )
  }
  const execute = async (
    job: () => Promise<unknown>, success: string | null, mutation = false,
    expected?: (observed: FleetSite) => boolean,
  ) => {
    if (operationInFlight.current || busy || (mutation && outcomeUnknown)) return
    operationInFlight.current = true
    const readRevision = readEpoch.current
    const currentRead = () => mutation || readRevision === readEpoch.current
    setBusy(true)
    setError(null)
    setMessage(null)
    setHealth(null)
    try {
      let receipt: unknown
      try {
        receipt = await job()
      } catch (cause) {
        if (cause instanceof StaticPublicationConflict) {
          if (currentRead()) setMessage(cause.message, "warning")
          return
        }
        if (mutation && !(cause instanceof StaticSiteInputRejected))
          setOutcomeUnknown(true)
        if (currentRead()) {
          setError(mutation
            ? (cause instanceof StaticSiteInputRejected
              ? cause.message
              : "Result unconfirmed. Refresh the site state before retrying; no automatic retry.")
            : cause instanceof Error ? cause.message : "Read failed.")
        }
        return
      }
      if (mutation) {
        try {
          const observed = await verifySiteMutation(site, receipt, expected)
          if (observed.activeRelease !== site.activeRelease) closeHtmlEditor()
        } catch {
          setOutcomeUnknown(true)
          setError("Site action result unconfirmed. Refresh the exact site state before retrying.")
          return
        }
      }
      if (mutation) {
        try {
          await onChange()
        } catch {
          setOutcomeUnknown(true)
          setError("Site action confirmed, but inventory refresh failed. Refresh before another write.")
          return
        }
        resetAssets()
      }
      if (currentRead()) setMessage(success)
    } finally {
      operationInFlight.current = false
      setBusy(false)
    }
  }
  const retire = async (job: () => Promise<unknown>) => {
    if (operationInFlight.current || busy || outcomeUnknown || inventoryLoading || site.state !== "stopped") return
    operationInFlight.current = true
    setBusy(true); setError(null); setMessage(null)
    try {
      await job()
      await onChange(site.id)
      onRemoved(site.name)
    } catch {
      setOutcomeUnknown(true)
      setError("Site removal unconfirmed. Refresh the owned inventory before retrying.")
    } finally { operationInFlight.current = false; setBusy(false) }
  }
  const action = async (name: "start" | "stop" | "restart" | "rollback") => {
    if (site.state === "unknown" || outcomeUnknown) return
    const label = name[0].toUpperCase() + name.slice(1)
    if (name !== "start" && !await confirmation.confirm({
      title: label + " site",
      description: "Apply " + name + " only to " + site.name + "?",
      confirmLabel: label,
    })) return
    void execute(() => mutate(endpoint + "/" + site.id + "/" + name, "POST"),
      name[0].toUpperCase() + name.slice(1) + " completed.", true,
      observed => name === "stop" ? observed.state === "stopped" :
        name === "rollback" ? observed.activeRelease === site.previousRelease :
        observed.state === "running")
  }
  const { zip, folder, publishHtml } = useSiteReleaseImport({
    site, busy, outcomeUnknown, html, editorReady, execute, setError, setMessage, confirm: confirmation.confirm,
  })
  const verify = async () => {
    if (operationInFlight.current || busy) return
    operationInFlight.current = true
    const revision = readEpoch.current
    setBusy(true)
    setVerifying(true)
    setHealth(null)
    try {
      const response = await fetch(endpoint + "/" + site.id + "/health", {
        credentials: "same-origin", cache: "no-store", signal: readSignal(),
      })
      if (!response.ok) throw new Error("HTTP verification is unavailable.")
      const ready = parseFleetHealth(await response.json())
      if (revision === readEpoch.current) setHealth(ready)
    } catch {
      if (revision === readEpoch.current) setHealth("error")
    } finally {
      operationInFlight.current = false
      setBusy(false)
      setVerifying(false)
    }
  }
  React.useEffect(() => {
    if (tab !== "Logs") return
    const controller = new AbortController()
    const finish = registerRead?.()
    void (async () => {
      try {
        const response = await fetch(endpoint + "/" + site.id + "/logs", {
          credentials: "same-origin", cache: "no-store", signal: readSignal(controller.signal),
        })
        if (!response.ok) throw new Error("Owned logs are not available.")
        const lines = parseFleetLogs(await response.json())
        if (!controller.signal.aborted) setLogSnapshot({ site, lines })
      } catch {
        if (!controller.signal.aborted) setLogSnapshot({ site, lines: null })
      }
    })().finally(() => finish?.())
    return () => { controller.abort(); finish?.() }
  }, [site, tab, registerRead])
  const configurationDisabled = busy || backupBusy || inventoryLoading || outcomeUnknown || site.state === "unknown"
  const applyConfiguration = async (source: string, target: string, content: string) => {
    if (configurationDisabled || !site.activeRelease || (site.state !== "running" && site.state !== "stopped")) return
    if (!await confirmation.confirm({
      title: "Apply configuration",
      description: "Create " + target + " in a new release of " + site.name +
        "? The previous release is retained. If the site is public, visitors will receive the new files.",
      confirmLabel: "Apply configuration",
    })) return
    const expectedBytes = site.bytes + new TextEncoder().encode(content).length
    void execute(() => mutate(endpoint + "/" + site.id + "/deploy", "PUT", JSON.stringify({
      configurationTemplate: source, expectedRelease: site.activeRelease, expectedState: site.state, content,
    }), "application/json"), "Configuration applied. Previous release retained.", true,
      observed => observed.activeRelease !== null && observed.activeRelease !== site.activeRelease &&
        observed.previousRelease === site.activeRelease && observed.state === site.state &&
        observed.fileCount === site.fileCount + 1 && observed.bytes === expectedBytes)
  }
  if (setup && onCompleteSetup && site.activeRelease) return <>
    {feedback}
    {error && <WorkspaceCard title="Setup status"><p role="alert" className="text-sm text-destructive">{error}</p></WorkspaceCard>}
    {outcomeUnknown && <OperationRecovery focusCheck
      message="The last operation is unconfirmed. Check the current website before another action."
      checkLabel="Check website" onCheck={!busy && !inventoryLoading ? onCheck : undefined} />}
    {site.state === "running" && !outcomeUnknown
      ? <WorkspaceCard title={<span ref={headingRef}>Website ready</span>} description="Step 3 of 3 · Running on the local network">
          <p className="text-sm font-medium">{site.name} <Badge variant="secondary">Running</Badge></p>
          <div className="flex flex-wrap gap-2">
            <a className={buttonVariants({ variant: "default" })} href={siteAddress(site)} target="_blank" rel="noopener noreferrer">Open website</a>
            <Button variant="outline" onClick={onCompleteSetup}>Manage website</Button>
          </div>
        </WorkspaceCard>
      : site.state === "stopped" ? <SiteConfigurationCard key={site.activeRelease} site={site}
          setup disabled={configurationDisabled} onApply={applyConfiguration}
          onStart={() => void action("start")} onExit={onCompleteSetup} />
      : <WorkspaceCard title="Check website status">
          <p className="text-sm text-muted-foreground">The process state is uncertain. Check the website before continuing.</p>
          <Button variant="outline" disabled={busy || inventoryLoading} onClick={onCheck}>Check website</Button>
        </WorkspaceCard>}
  </>
  return (
    <ProjectWorkspace label="Website sections" value={tab} defaultValue="Overview" disabled={backupBusy}
      onTab={value => { if (!backupBusy) onTab?.(value as SiteTab) }}
      tabs={[["Overview", "Overview"], ["Files", "Files"], ["Versions", "Deployments"], ["Logs", "Logs"],
        ["Traffic", "Traffic"], ["Public access", "Public access"], ["Backups", "Backups"], ["Settings", "Settings"]]}
      summary={<SiteRuntimeSummary site={site} headingRef={headingRef}
        inventoryLoading={inventoryLoading} outcomeUnknown={outcomeUnknown} health={health} verifying={verifying}
        busy={busy} backupBusy={backupBusy} action={action} verify={verify} onCheck={onCheck}
        tab={tab} onTab={onTab} error={error} feedback={feedback} />}>
          <ProjectWorkspacePanel value="Overview" keepMounted>
            {site.state === "stopped" && !site.activeRelease && onTab && <WorkspaceCard title="Complete website setup">
              <p className="text-sm text-muted-foreground">Add HTML, a ZIP, or a folder and deploy the files before starting this website.</p>
              <Button disabled={busy || backupBusy || inventoryLoading || outcomeUnknown} onClick={() => {
                focusFiles.current = true
                onTab("Files")
              }}>
                <FolderOpen aria-hidden="true" /> Add files
              </Button>
            </WorkspaceCard>}
            <SiteProcessSummary site={site} unverified={outcomeUnknown} details={[
              { label: "Runtime environment", value: "Node.js · static HTTP server" },
              { label: "Activation method", value: activation ? ({ publish: "Publish", rollback: "Rollback", restore: "Restore", prune: "Not recorded" })[activation.action] : "Not recorded" },
              { label: "Last activation", value: activation ? localEventTime(activation.at) : "Not recorded" },
              { label: "Rollback target", value: site.previousRelease ? shortRelease(site.previousRelease) : "None", title: site.previousRelease ?? undefined },
            ]} />
          </ProjectWorkspacePanel>
          <ProjectWorkspacePanel value="Files" keepMounted>
            <SiteActiveAssetsCard site={site} filesHeadingRef={filesHeadingRef} busy={busy}
              assets={assets} assetsLoading={assetsLoading} toggleAssets={toggleAssets} />
            {tab === "Files" && site.activeRelease && <SiteConfigurationCard key={site.activeRelease}
              site={site} disabled={configurationDisabled} onApply={applyConfiguration} />}
            {tab === "Files" && <SiteReleaseImportCard key={site.id + ":" + (site.activeRelease ?? "draft")}
              siteId={site.id} hasRelease={Boolean(site.activeRelease)}
              disabled={busy || backupBusy || inventoryLoading || outcomeUnknown || site.state === "unknown"}
              onZip={zip} onFolder={folder} github={
<StaticGitHubRelease key={site.activeRelease ?? "draft"} siteName={site.name}
              disabled={busy || backupBusy || inventoryLoading || outcomeUnknown || site.state === "unknown"}
              onDeploy={async (selection, digest) => {
                if (site.state !== "running" && site.state !== "stopped") return
                if (!await confirmation.confirm({
                  title: "Deploy GitHub release",
                  description: "Replace the active release of " + site.name + " with commit " + selection.commit.slice(0, 12) +
                    "? If this site is already public, visitors will see the new files.",
                  confirmLabel: "Deploy",
                })) return
                void execute(() => mutate(endpoint + "/" + site.id + "/deploy-github", "POST", JSON.stringify({
                  ...selection, digest, expectedRelease: site.activeRelease, expectedState: site.state,
                }), "application/json"), "GitHub release deployed. The previous release is available in Deployments.", true,
                  observed => observed.activeRelease !== null && observed.activeRelease !== site.activeRelease &&
                    observed.previousRelease === site.activeRelease && observed.state === site.state)
              }} /> } />}
            {site.fileCount <= 1 && <SiteQuickHtml site={site} busy={busy} outcomeUnknown={outcomeUnknown}
              htmlLoading={htmlLoading} editorVisible={editorVisible} editorReady={editorReady} editorRelease={editorRelease}
              html={html} setHtml={setHtml} toggleHtmlEditor={toggleHtmlEditor} publishHtml={publishHtml} />}
          </ProjectWorkspacePanel>
          <ProjectWorkspacePanel value="Versions" keepMounted>
            <WorkspaceCard title="Saved releases" action={<Button variant="outline" className="min-w-44" disabled={busy || inventoryLoading} onClick={toggleVersions}>
                <History /> {versions !== null ? "Hide versions" : versionsLoading ? "Cancel version read" : "Manage versions"}
              </Button>}>
            <RefreshStatus pageRead pending={versionsLoading || inventoryLoading}>
              {versionsLoading || inventoryLoading ? <span className="sr-only">Reading saved releases…</span> : versions === null ? "Releases not read yet." : "Release inventory verified."}
            </RefreshStatus>
            <SiteVersionHistory site={site} versions={versions} busy={busy || outcomeUnknown || inventoryLoading || versionsLoading}
              previewBase={siteAddress(site)} onVersionAction={versionAction} />
            </WorkspaceCard>
            <WorkspaceCard title="Rollback"
              action={<Button variant="outline" disabled={busy || outcomeUnknown || site.state === "unknown" || !site.canRollback}
                onClick={() => action("rollback")}><History aria-hidden="true" />Rollback</Button>}>
              {site.previousRelease && <p className="text-sm break-all">{shortRelease(site.previousRelease)}</p>}
            </WorkspaceCard>
            <WorkspaceCard title="Deployment history"><SiteDeploymentHistory site={site} /></WorkspaceCard>
          </ProjectWorkspacePanel>
          <ProjectWorkspacePanel value="Traffic">
            {tab === "Traffic" && <TrafficPanel standalone key={site.id} projectId={site.id} kind="static" refreshVersion={refreshVersion} />}
          </ProjectWorkspacePanel>
          <ProjectWorkspacePanel value="Public access" keepMounted>
            <StaticPublicAccessPanel siteId={site.id} siteName={site.name} running={site.state === "running"}
              disabled={busy || outcomeUnknown} refreshToken={refreshVersion} visible={tab === "Public access"} />
          </ProjectWorkspacePanel>
          <ProjectWorkspacePanel value="Logs">
            <WorkspaceCard title="Runtime logs">
              {!currentLogs && <HostingLoading label="Reading owned logs…" panel />}
              {currentLogs && currentLogs.lines === null && <p role="status" className="text-muted-foreground text-sm">
                Owned logs unavailable.
              </p>}
              {currentLogs?.lines && <ProjectLogOutput label="Owned runtime logs">
                {currentLogs.lines.length ? currentLogs.lines.join("\n") : "No owned logs"}
              </ProjectLogOutput>}
            </WorkspaceCard>
          </ProjectWorkspacePanel>
          <ProjectWorkspacePanel value="Backups">
            {tab === "Backups" && <ProjectBackupsPanel target={{ kind: "static", id: site.id, captureAllowed: site.state === "stopped" }}
              disabled={(!backupBusy && busy) || outcomeUnknown || inventoryLoading} refreshVersion={refreshVersion}
              onBusy={value => { operationInFlight.current = value; setBusy(value); setBackupBusy(value); onBackupBusy?.(value) }} />}
          </ProjectWorkspacePanel>
          <ProjectWorkspacePanel value="Settings" keepMounted>
            {tab === "Settings" && <HostingRecoveryPanel key={site.id} kind="static" id={site.id}
              readable enabled={!busy && !outcomeUnknown && !inventoryLoading}
              refreshVersion={refreshVersion} runtimeRevision={JSON.stringify([site.state, site.activeRelease, site.pid])} onBusy={setBusy} />}
            <WorkspaceCard title="Website information">
              <p className="break-all font-mono text-xs">{site.id}</p>
            </WorkspaceCard>
            <StaticProjectManagement site={site} scope={JSON.stringify([site, tab, refreshVersion])}
              uncertain={outcomeUnknown} checking={busy || inventoryLoading}
              enabled={tab === "Settings" && !busy && !outcomeUnknown && !inventoryLoading && site.state === "stopped"}
              retire={retire} />
          </ProjectWorkspacePanel>
      {confirmation.dialog}
    </ProjectWorkspace>
  )
}
