import * as React from "react"
import { Link, useSearchParams } from "react-router-dom"
import { Archive, Boxes } from "lucide-react"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { parseObservabilitySnapshot, type ObservabilitySnapshot } from "@/lib/observability-schema"
import { parseH3Tools, type H3Tools } from "@/lib/termux-center-schema"
import { TermuxFileExplorer } from "@/app/termux/full-files"
import { TermuxTerminalPanel } from "@/app/termux/terminal-panel"
import { SSHConnectionsPanel } from "@/app/local-agent/ssh-connections-panel"
import { FullTermuxBackups } from "@/app/termux/system-backups"
import { ProjectRecoveryReadiness } from "@/app/termux/project-recovery-readiness"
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

function GuardNotice({ children }: { children: React.ReactNode }) {
  return <p className="text-muted-foreground text-xs">{children}</p>
}

export type TermuxSection = "packages" | "files" | "backups" | "terminal" | "agents"

const sectionTitles: Record<TermuxSection, string> = {
  packages: "Packages & Software",
  files: "File Manager",
  backups: "Backups & Recovery",
  terminal: "Terminal",
  agents: "Agents & API",
}

export default function TermuxCenterPage({ section = "packages" }: { section?: TermuxSection }) {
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
  const tooling = tools?.tools ?? []
  const overviewTracked = ["packages", "backups", "terminal"].includes(section)
  const overviewFailed = (section === "packages" && errors.snapshot) ||
    (["backups", "terminal"].includes(section) && errors.tools)
  const overviewSource = section === "packages" ? "Observability" : "Tool inventory"

  const sourceStatus = overviewTracked && <p role="status" className="text-xs text-muted-foreground">
    {overviewSource}: {reading ? "Loading…" : overviewFailed ? "Unavailable · retry" :
      lastOverviewRead === null ? "Not checked" : "Ready"}
    {lastOverviewRead !== null && !reading &&
      <span> · last successful read {new Date(lastOverviewRead).toLocaleTimeString()}</span>}
  </p>
  return (
    <StandardPageLayout title={sectionTitles[section]} refreshDisabled={reading}
      onRefresh={() => { setSectionRefreshToken(value => value + 1); void refresh() }}>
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
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Archive className="size-5" /> Backup readiness</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {sourceStatus}
                <Badge variant="outline"><Boxes className="size-3" /> Restic: {restic?.state ?? "unverified"}</Badge>
                {errors.tools && <p role="alert">Optional tool detection unavailable.</p>}
                <GuardNotice>
                  These are local recovery mechanisms, not off-device disaster recovery.
                  Keep an independent copy and its recovery key outside this phone.
                  Termux backups, PocketHost workspace snapshots, and website versions are separate.
                  Restores use an isolated location.
                </GuardNotice>
                <Link to="/sites" className={buttonVariants({ variant: "link", className: "underline" })}>Website versions</Link>
                <div className="flex flex-wrap gap-2">{tooling.map(item =>
                  <Badge key={item.id} variant="outline">{item.id}: {item.state}</Badge>)}</div>
              </CardContent>
            </Card>
            <div className="space-y-2">
              <h2 className="text-sm font-semibold">1. PocketHost workspace</h2>
              <p className="text-xs text-muted-foreground">Fast snapshots of PocketHost-owned files only.</p>
              <WorkspaceBackupActions refreshToken={sectionRefreshToken} />
            </div>
            <div className="space-y-2">
              <h2 className="text-sm font-semibold">2. Encrypted workspace archive</h2>
              <p className="text-xs text-muted-foreground">Restic protects the workspace locally; recovery needs the key.</p>
              <ResticActions detected={restic?.state === "detected"} refreshToken={sectionRefreshToken} />
            </div>
            <div className="space-y-2">
              <h2 className="text-sm font-semibold">3. Termux system archive</h2>
              <p className="text-xs text-muted-foreground">Choose HOME, PREFIX or both. Restores go to staging.</p>
              <FullTermuxBackups detected={restic?.state === "detected"} refreshToken={sectionRefreshToken} />
            </div>
          </>}
          {section === "terminal" && <>
            <Card size="sm"><CardContent>
              <nav aria-label="Terminal mode" className="flex flex-wrap gap-2">
                <Link to="/terminal" aria-current={!sshView ? "page" : undefined} className={buttonVariants({ variant: sshView ? "outline" : "secondary" })}>Local shell</Link>
                <Link to="/terminal?view=ssh" aria-current={sshView ? "page" : undefined} className={buttonVariants({ variant: sshView ? "secondary" : "outline" })}>SSH connections</Link>
                <Link to="/services/ssh" className={buttonVariants({ variant: "ghost" })}>SSH server</Link>
              </nav>
              <p className="mt-2 text-xs text-muted-foreground">Switching views can disconnect the single-client terminal.</p>
            </CardContent></Card>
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
