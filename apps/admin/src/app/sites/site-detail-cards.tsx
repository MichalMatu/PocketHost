import * as React from "react"
import { Activity, FolderOpen, Play, RotateCw, Square, FileArchive } from "lucide-react"
import { type HostingHeadingRef } from "@/app/hosting/use-hosting-route-focus"
import { hostingHttpLabel, hostingProcessLabel } from "@/app/hosting/hosting-status"
import { WorkspaceCard } from "@/components/project-workspace"
import { OperationRecovery } from "../hosting/operation-recovery"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { formatBytes } from "@/lib/format-memory"
import type { FleetSite } from "@/lib/site-fleet-schema"
import type { SiteTab } from "./site-route"
import { endpoint, siteAddress } from "./site-client"

type SummaryProps = {
  site: FleetSite; headingRef?: HostingHeadingRef
  inventoryLoading: boolean; outcomeUnknown: boolean; health: boolean | "error" | null; verifying: boolean
  busy: boolean; backupBusy: boolean; action: (operation: "start" | "stop" | "restart") => void; verify: () => void
  onCheck?: () => void; tab?: SiteTab; onTab?: (tab: SiteTab) => void; error: string | null; feedback?: React.ReactNode
}
export function SiteRuntimeSummary({ site, headingRef, inventoryLoading, outcomeUnknown, health, verifying,
  busy, backupBusy, action, verify, onCheck, tab, onTab, error, feedback }: SummaryProps) {
  return (
      <WorkspaceCard title={<span ref={headingRef}>{site.name}</span>}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
          <span role="status" className="sr-only" data-inventory-read-status="">{inventoryLoading ? "Reading owned site inventory…" : ""}</span>
          <span className="inline-flex items-center gap-1">Process:
            <Badge variant={!outcomeUnknown && site.state === "running" ? "secondary" : "outline"}>{hostingProcessLabel(outcomeUnknown ? null : site.state)}</Badge>
          </span>
          <span>Port: {site.port}</span>
          <span>{site.fileCount} files · {formatBytes(site.bytes)}</span>
          <span>{site.releases} releases</span>
          <span className="min-w-36 shrink-0">
            <Badge variant="outline" role={health === "error" ? "alert" : "status"}>
              HTTP readiness: {hostingHttpLabel(health === "error" ? "check-failed" : health, verifying)}
            </Badge>
          </span>
        </div>
        {site.state === "unknown" && <p role="alert" className="text-destructive text-sm">
          Process identity is uncertain. All mutations are blocked; no unverified process is signalled.
        </p>}
        <div className="flex flex-wrap gap-2" aria-busy={busy}>
          {busy && !verifying && <p role="status" className="sr-only">Working with this owned site…</p>}
          {!outcomeUnknown && !inventoryLoading && site.state === "running" && <a className={buttonVariants({ variant: "outline" })} target="_blank" rel="noopener noreferrer" href={siteAddress(site)}>Open hosted site</a>}
          {site.state === "running" ? <>
            <Button variant="outline" disabled={busy || outcomeUnknown} onClick={() => action("restart")}><RotateCw /> Restart</Button>
            <Button variant="outline" disabled={busy || outcomeUnknown} onClick={() => action("stop")}><Square /> Stop</Button>
          </> : <Button disabled={busy || outcomeUnknown || site.state === "unknown" || !site.activeRelease}
            onClick={() => action("start")}><Play /> Start</Button>}
          <Button variant="outline" disabled={busy} onClick={verify}><Activity /> Verify HTTP</Button>
        </div>
        {outcomeUnknown && <OperationRecovery focusCheck
          message="Write actions are paused for this site until the owned inventory is refreshed. Read-only logs and HTTP checks remain available."
          checkLabel="Check website"
          onCheck={!busy && !backupBusy && !inventoryLoading ? onCheck : undefined}
          onOpenLogs={!busy && !backupBusy && tab !== "Logs" && onTab ? () => onTab("Logs") : undefined} />}
        {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
        {feedback}
      </WorkspaceCard>
  )
}

type ActiveAssetsProps = {
  site: FleetSite; filesHeadingRef: React.Ref<HTMLSpanElement>; busy: boolean
  assets: { name: string; bytes: number }[] | null; assetsLoading: boolean; toggleAssets: () => void
}
export function SiteActiveAssetsCard({ site, filesHeadingRef, busy, assets, assetsLoading, toggleAssets }: ActiveAssetsProps) {
  return (
            <WorkspaceCard title={<span ref={filesHeadingRef} tabIndex={-1}>Active files</span>} description={site.activeRelease ? site.fileCount + " files · " + formatBytes(site.bytes) : "No files deployed yet."}>
            <div className="flex flex-wrap gap-2">
              {site.activeRelease && <a
                className={buttonVariants({ variant: "outline" })}
                href={endpoint + "/" + site.id + "/export"}
                download={site.id + "-" + site.activeRelease + ".zip"}>
                <FileArchive /> Download active ZIP
              </a>}
              <Button variant="outline" className="min-w-40" disabled={busy || site.state === "unknown" || !site.activeRelease}
                onClick={toggleAssets}>
                <FolderOpen /> {assetsLoading ? "Cancel asset read" : assets !== null ? "Hide assets" : "Browse files"}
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
                  <span className="shrink-0">{formatBytes(item.bytes)}</span>
                </div>)}
                {assets.length === 0 && <p className="text-muted-foreground text-xs">No active files.</p>}
              </div>
            </section>}
            </WorkspaceCard>
  )
}
