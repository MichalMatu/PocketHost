import { ReleaseHistoryRow } from "../hosting/release-history-row"
import { WorkspaceCard } from "@/components/project-workspace"
import { buttonVariants } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { formatBytes } from "@/lib/format-memory"
import { formatUptime } from "@/lib/format-uptime"
import type { FleetRelease, FleetSite } from "@/lib/site-fleet-schema"

export function SiteProcessSummary({ site, details = [], pending = false, unverified = false }: { pending?: boolean; unverified?: boolean; site: Pick<FleetSite, "state" | "activeRelease" | "pid" | "startTicks" | "memoryBytes" | "uptimeSeconds">; details?: { label: string; value: string; title?: string }[] }) {
  return (
    <>
        <WorkspaceCard title="Runtime metrics">
        <dl className="grid gap-4 text-sm sm:grid-cols-2" aria-busy={pending}>
          <div className="min-w-0 space-y-1">
            <dt className="text-xs text-muted-foreground">Process memory</dt>
            <dd className="text-lg font-semibold tabular-nums">
              {pending ? "Reading…" : unverified ? "Not verified" : site.memoryBytes === null ? "Not measured" : formatBytes(site.memoryBytes)}
            </dd>
            <dd className="text-xs text-muted-foreground">Verified child process</dd>
          </div>
          <div className="min-w-0 space-y-1">
            <dt className="text-xs text-muted-foreground">Uptime</dt>
            <dd className="text-lg font-semibold tabular-nums">
              {pending ? "Reading…" : unverified ? "Not verified" : site.uptimeSeconds === null ? (site.state === "stopped" ? "Not running" : "Not measured") : formatUptime(site.uptimeSeconds)}
            </dd>
            <dd className="text-xs text-muted-foreground">Since process start</dd>
          </div>
        </dl>
        </WorkspaceCard>
        <WorkspaceCard title="Runtime details">
          <dl className="grid gap-4 sm:grid-cols-2" aria-busy={pending}>
            <div className="min-w-0 space-y-1">
              <dt className="text-xs text-muted-foreground">Active release</dt>
              <dd className="truncate font-mono text-sm font-medium"
                title={unverified ? undefined : site.activeRelease ?? "No release published"}>
                {pending ? "Reading…" : unverified ? "Not verified" : site.activeRelease ? site.activeRelease.slice(0, 12) + "…" : "Not published"}
              </dd>
            </div>
            <div className="min-w-0 space-y-1">
              <dt className="text-xs text-muted-foreground">Verified process</dt>
              <dd className="font-mono text-sm font-medium tabular-nums" title={unverified || site.startTicks === null ? undefined : "Start ticks: " + site.startTicks}>
                {pending ? "Reading…" : unverified ? "Not verified" : site.pid === null ? (site.state === "stopped" ? "Not running" : "Not verified") : "PID " + site.pid}
              </dd>
            </div>
            {details.map(detail => <div key={detail.label} className="min-w-0 space-y-1">
              <dt className="text-xs text-muted-foreground">{detail.label}</dt>
              <dd className="break-words text-sm font-medium" title={detail.title}>{detail.value}</dd>
            </div>)}
          </dl>
        </WorkspaceCard>
    </>
  )
}

type VersionProps = {
  site: FleetSite
  versions: FleetRelease[] | null
  busy: boolean
  previewBase: string
  onVersionAction: (release: FleetRelease, action: "restore" | "prune") => void
}

export function SiteVersionHistory({ site, versions, busy, previewBase, onVersionAction }: VersionProps) {
  return (
    <>
        {versions !== null && <section className="space-y-3" aria-label={"Saved versions of " + site.name}>
          <div>
            <p className="text-muted-foreground text-xs">Preview, restore or remove saved releases. Active and rollback versions are protected.</p>
          </div>
          {versions.length === 0 && <p className="text-muted-foreground text-xs">No versions published yet.</p>}
          <ol className="divide-y text-sm">
            {versions.map(release => <ReleaseHistoryRow key={release.id} actions={<>
                {site.state === "running" && <a
                  href={previewBase + "__versions/" + release.id + "/"}
                  target="_blank" rel="noopener noreferrer"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >Preview</a>}
                <Button size="sm" variant="outline"
                  disabled={busy || site.state === "unknown" || release.active}
                  onClick={() => onVersionAction(release, "restore")}>Restore</Button>
                <Button size="sm" variant="outline"
                  disabled={busy || site.state === "unknown" || release.active || release.rollbackTarget}
                  onClick={() => onVersionAction(release, "prune")}>Delete archive</Button>
              </>}>
              <div className="space-y-1 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="break-all font-mono">{release.id}</span>
                  {release.active && <Badge variant="secondary">Active</Badge>}
                  {release.rollbackTarget && <Badge variant="outline">Quick rollback</Badge>}
                </div>
                <p className="text-muted-foreground">
                  <time dateTime={release.createdAt}>{new Date(release.createdAt).toLocaleString()}</time>
                  {" · "}{release.fileCount} files{" · "}{formatBytes(release.bytes)}
                </p>
              </div>
            </ReleaseHistoryRow>)}
          </ol>
          <p className="text-muted-foreground text-xs">Pre-existing running sites may need a manual Restart once to enable archived preview links. Restore works without a restart.</p>
        </section>}
    </>
  )
}

export function SiteDeploymentHistory({ site }: { site: FleetSite }) {
  return (
    <>
        {site.history.length > 0 ? <section className="space-y-2">
          <ol className="max-h-48 space-y-1 overflow-auto text-xs">
            {site.history.map((event, i) => <li key={event.at + i} className="flex flex-wrap justify-between gap-2 border-b py-1">
              <span>{event.action} · {event.from?.slice(0, 11) ?? "new"} → {event.to.slice(0, 11)}</span>
              <time dateTime={event.at} className="text-muted-foreground">{new Date(event.at).toLocaleString()}</time>
            </li>)}
          </ol>
        </section> : <p className="text-muted-foreground">No deployment history yet.</p>}
    </>
  )
}
