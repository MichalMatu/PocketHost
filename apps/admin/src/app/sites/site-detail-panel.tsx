import { useHostingToast } from "../use-hosting-toast"
import { usePageReadRegistration } from "@/contexts/page-read-context"
import * as React from "react"
import { Activity, FolderOpen, History, Play, RotateCw, Square, Upload, FileArchive } from "lucide-react"

import { RefreshStatus } from "@/components/refresh-status"
import { HostingLoading } from "@/components/hosting-loading"
import { TrafficPanel } from "@/components/traffic-panel"
import { type SiteTab } from "./site-route"
import { ProjectWorkspace, ProjectWorkspacePanel, WorkspaceCard } from "@/components/project-workspace"
import { StaticProjectManagement } from "./static-project-management"
import { HostingRecoveryPanel } from "../hosting/hosting-recovery-panel"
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
import { CodeTextarea } from "@/components/project-code-textarea"
import { ProjectLogOutput } from "@/components/project-log-output"
import { Input } from "@/components/ui/input"
import { formatBytes } from "@/lib/format-memory"
import { localEventTime, shortRelease } from "../projects/node-project-display"
import { parseFleetHealth, parseFleetLogs, parseFleetSite, type FleetRelease, type FleetSite } from "@/lib/site-fleet-schema"
import { endpoint, maxStarterHtml, readSignal, mutate, siteAddress, StaticSiteInputRejected, StaticPublicationConflict } from "./site-client"

export function SiteDetailPanel({ site, tab, onTab, onChange, onRemoved, feedback, refreshVersion = 0, inventoryLoading = false, onBackupBusy }: {
  site: FleetSite; tab?: SiteTab; onTab?: (tab: SiteTab) => void
  feedback?: React.ReactNode; refreshVersion?: number; inventoryLoading?: boolean; onBackupBusy?: (busy: boolean) => void
  onChange: (removedId?: string) => Promise<void>; onRemoved: (name: string, outcome: "archived" | "deleted") => void
}) {
  const [busy, setBusy] = React.useState(false)
  const [backupBusy, setBackupBusy] = React.useState(false)
  // React state is applied after this event turn; the ref prevents a second
  // mutation/read from entering the same site while the first is in flight.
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
  const folderInput = React.useRef<HTMLInputElement>(null)
  React.useEffect(() => {
    folderInput.current?.setAttribute("webkitdirectory", "")
    folderInput.current?.setAttribute("directory", "")
  }, [])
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
          const response = await fetch(endpoint + "/" + site.id, {
            credentials: "same-origin", cache: "no-store", signal: readSignal(),
          })
          if (!response.ok) throw new Error("site-readback-unavailable")
          const observed = parseFleetSite(await response.json())
          const ack = receipt as FleetSite | null
          if (!ack || ack.id !== site.id || observed.id !== site.id ||
              ack.state !== observed.state || ack.activeRelease !== observed.activeRelease ||
              ack.pid !== observed.pid || ack.startTicks !== observed.startTicks ||
              ack.port !== observed.port || ack.previousRelease !== observed.previousRelease ||
              ack.releases !== observed.releases || ack.canRollback !== observed.canRollback ||
              ack.fileCount !== observed.fileCount || ack.bytes !== observed.bytes ||
              ack.history.length !== observed.history.length ||
              (expected && !expected(observed)))
            throw new Error("site-state-drift")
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
  const retire = async (outcome: "archived" | "deleted", job: () => Promise<unknown>) => {
    if (operationInFlight.current || busy || outcomeUnknown || inventoryLoading || site.state !== "stopped") return
    operationInFlight.current = true
    setBusy(true); setError(null); setMessage(null)
    try {
      await job()
      await onChange(site.id)
      onRemoved(site.name, outcome)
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
  return (
    <ProjectWorkspace label="Website sections" value={tab} defaultValue="Overview" disabled={backupBusy}
      onTab={value => { if (!backupBusy) onTab?.(value as SiteTab) }}
      tabs={[["Overview", "Overview"], ["Files", "Files"], ["Versions", "Deployments"], ["Logs", "Logs"],
        ["Traffic", "Traffic"], ["Public access", "Public access"], ["Backups", "Backups"], ["Settings", "Settings"]]}
      summary={<WorkspaceCard title={site.name}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
          <span role="status" className="sr-only" data-inventory-read-status="">{inventoryLoading ? "Reading owned site inventory…" : ""}</span>
          <Badge variant={site.state === "running" ? "secondary" : "outline"}>{site.state}</Badge>
          <span>Port: {site.port}</span>
          <span>{site.fileCount} files · {formatBytes(site.bytes)}</span>
          <span>{site.releases} releases</span>
          <span className="min-w-36 shrink-0">
            <Badge variant="outline" role={health === "error" ? "alert" : "status"}>
              HTTP: {verifying ? "checking" : health === null ? "not checked" :
                health === "error" ? "check failed" : health ? "ready" : "not ready"}
            </Badge>
          </span>
        </div>
        {site.state === "unknown" && <p role="alert" className="text-destructive text-sm">
          Process identity is uncertain. All mutations are blocked; no unverified process is signalled.
        </p>}
        <div className="flex flex-wrap gap-2" aria-busy={busy}>
          {busy && !verifying && <p role="status" className="sr-only">Working with this owned site…</p>}
          {site.state === "running" && <a className={buttonVariants({ variant: "outline" })} target="_blank" rel="noopener noreferrer" href={siteAddress(site)}>Open hosted site</a>}
          {site.state === "running" ? <>
            <Button variant="outline" disabled={busy || outcomeUnknown} onClick={() => action("restart")}><RotateCw /> Restart</Button>
            <Button variant="outline" disabled={busy || outcomeUnknown} onClick={() => action("stop")}><Square /> Stop</Button>
          </> : <Button disabled={busy || outcomeUnknown || site.state === "unknown" || !site.activeRelease}
            onClick={() => action("start")}><Play /> Start</Button>}
          <Button variant="outline" disabled={busy || outcomeUnknown || site.state === "unknown" || !site.canRollback}
            onClick={() => action("rollback")}><History /> Rollback</Button>
          <Button variant="outline" disabled={busy} onClick={verify}><Activity /> Verify HTTP</Button>
        </div>
        {outcomeUnknown && <p role="alert" className="text-destructive text-sm">
          Write actions are paused for this site until the owned inventory is refreshed.
          Read-only logs and HTTP checks remain available.
        </p>}
        {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
        {feedback}
      </WorkspaceCard>}>
          <ProjectWorkspacePanel value="Overview" keepMounted>
            <SiteProcessSummary site={site} details={[
              { label: "Runtime environment", value: "Node.js · static HTTP server" },
              { label: "Activation method", value: activation ? ({ publish: "Publish", rollback: "Rollback", restore: "Restore", prune: "Not recorded" })[activation.action] : "Not recorded" },
              { label: "Last activation", value: activation ? localEventTime(activation.at) : "Not recorded" },
              { label: "Rollback target", value: site.previousRelease ? shortRelease(site.previousRelease) : "None", title: site.previousRelease ?? undefined },
            ]} />
          </ProjectWorkspacePanel>
          <ProjectWorkspacePanel value="Files" keepMounted>
            <WorkspaceCard title="Quick HTML website">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs text-muted-foreground">
                    Edit index.html → Publish HTML → Start → Open hosted site.
                    Open the editor again to update; each publish creates a rollback version.
                  </p>
                </div>
                <Button variant="outline" className="min-w-40"
                  disabled={busy || outcomeUnknown || site.state === "unknown" || site.fileCount > 1}
                  onClick={toggleHtmlEditor}>
                  {htmlLoading ? "Cancel HTML read" : editorVisible ? "Hide HTML editor" :
                    site.activeRelease ? "Edit current HTML" : "Edit starter HTML"}
                </Button>
              </div>
              {site.fileCount > 1 && <p className="text-xs text-muted-foreground">
                The quick editor is for single-file HTML sites. Existing multi-file releases are left unchanged.
              </p>}
              {editorVisible && htmlLoading && <p role="status" className="sr-only">Loading active index.html…</p>}
              {editorReady && <div className="space-y-2">
                <label className="block text-xs font-medium" htmlFor={site.id + "-html"}>
                  index.html source
                </label>
                <p className="text-xs text-muted-foreground">
                  {editorRelease ? "Editing active release " + editorRelease.slice(0, 12) + "…" : "Editing new starter page"}
                </p>
                <CodeTextarea id={site.id + "-html"} rows={11} maxLength={maxStarterHtml}
                  value={html} onChange={event => setHtml(event.target.value)}
                  disabled={busy || outcomeUnknown || site.state === "unknown"}
                />
                <p className="text-xs text-muted-foreground">
                  One static index.html, maximum 32 KiB. Publishing does not start a stopped site.
                  Each publish creates a new version you can roll back.
                </p>
                <Button disabled={busy || outcomeUnknown || !editorReady || site.state === "unknown" || !html.trim() ||
                  new TextEncoder().encode(html).length > maxStarterHtml}
                  onClick={publishHtml}>
                  Publish HTML
                </Button>
              </div>}
            </WorkspaceCard>
            <WorkspaceCard title="Import release">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm font-medium" htmlFor={site.id + "-zip"}>
                  <FileArchive className="size-4" /> Upload static ZIP
                </label>
                <Input id={site.id + "-zip"} type="file" accept=".zip,application/zip"
                  disabled={busy || outcomeUnknown || site.state === "unknown"} onChange={zip} />
                <p className="text-xs text-muted-foreground">
                  Max 9 MiB compressed, root index.html required. Upload publishes a new immutable release.
                </p>
              </div>
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm font-medium" htmlFor={site.id + "-folder"}>
                  <Upload className="size-4" /> Upload folder
                </label>
                <Input ref={folderInput} id={site.id + "-folder"} type="file" multiple
                  disabled={busy || outcomeUnknown || site.state === "unknown"} onChange={folder} />
              </div>
            </div>
            </WorkspaceCard>
            <WorkspaceCard title="Active files">
            <div className="flex flex-wrap gap-2">
              {site.activeRelease && <a
                className={buttonVariants({ variant: "outline" })}
                href={endpoint + "/" + site.id + "/export"}
                download={site.id + "-" + site.activeRelease + ".zip"}>
                <FileArchive /> Download active ZIP
              </a>}
              <Button variant="outline" className="min-w-40" disabled={busy || site.state === "unknown" || !site.activeRelease}
                onClick={toggleAssets}>
                <FolderOpen /> {assetsLoading ? "Cancel asset read" : assets !== null ? "Hide assets" : "Inspect assets"}
              </Button>
            </div>
            {assetsLoading && <p role="status" className="sr-only">
              Reading active release assets…
            </p>}
            {assets !== null && <section className="space-y-2" aria-label={"Active assets of " + site.name}>
              <h3 className="text-sm font-semibold">Active release assets ({assets.length})</h3>
              <div className="max-h-72 overflow-auto">
                {assets.map(item => <div key={item.name} className="flex justify-between gap-3 border-b py-2 text-xs">
                  <span className="break-all font-mono">{item.name}</span>
                  <span className="shrink-0">{item.bytes} B</span>
                </div>)}
                {assets.length === 0 && <p className="text-muted-foreground text-xs">No active files.</p>}
              </div>
            </section>}
            </WorkspaceCard>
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
              enabled={tab === "Settings" && !busy && !outcomeUnknown && !inventoryLoading && site.state === "stopped"}
              retire={retire} />
          </ProjectWorkspacePanel>
      {confirmation.dialog}
    </ProjectWorkspace>
  )
}
