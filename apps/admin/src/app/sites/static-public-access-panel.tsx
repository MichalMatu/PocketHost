import { useHostingToast } from "../use-hosting-toast"
import * as React from "react"
import { Copy, ExternalLink } from "lucide-react"
import { useNavigate } from "react-router-dom"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Button, buttonVariants } from "@/components/ui/button"
import { WorkspaceCard } from "@/components/project-workspace"
import { useActionConfirmation } from "@/components/action-confirmation"
import { RefreshStatus } from "@/components/refresh-status"
import { usePageReadPending } from "@/contexts/page-read-context"
import { siteDetailPath } from "./site-route"
import { nodeDetailPath } from "../projects/node-route"
import { isActivePublication, useStaticPublications, type StaticPublication, type NodePublicationRead, type PublicationKind } from "./use-static-publications"

function statusLabel(item: StaticPublication): string {
  if (item.named) return (item.named.phase === "published" ? "" : "Publication state unconfirmed · ") +
    "App " + item.named.application + " · Connector " + item.named.connector + " · " +
    (item.named.https === "reachable" ? "HTTPS verified at publication" : "HTTPS not verified by panel")
  switch (item.state) {
    case "starting": return item.reason === "waiting-public-url" ? "Waiting for public URL…" : "Starting tunnel…"
    case "stopping": return "Stopping…"
    case "url-assigned":
      return item.reason === "public-https-checking" ? "URL assigned · Verifying HTTPS…" :
        item.reason === "public-https-verified" ? "Public HTTPS verified" :
        item.reason === "public-https-unconfirmed" ? "URL assigned · public HTTPS not confirmed" :
          "URL assigned · public reachability not verified"
    case "failed": return "Publication failed"
    case "unknown": return "Stop unconfirmed · publication blocked"
    default: return "Not published"
  }
}

/** Combined read-only inventory; each runtime retains its existing transport. */
export function ActivePublicationsPanel({ refreshToken = 0 }: { refreshToken?: number }) {
  const navigate = useNavigate()
  const site = useStaticPublications(undefined, refreshToken, true, "site")
  const node = useStaticPublications(undefined, refreshToken, true, "node")
  const python = useStaticPublications(undefined, refreshToken, true, "python")
  const sources = [
    { kind: "site", label: "Static", ...site },
    { kind: "node", label: "Node.js", ...node },
    { kind: "python", label: "Python", ...python },
  ] as const
  const pending = sources.some(source => source.foregroundPending || (!source.snapshot && !source.error))
  usePageReadPending(pending)
  const failed = sources.filter(source => source.error)
  const rows = sources.flatMap(source => source.error ? [] :
    (source.snapshot?.publications ?? []).filter(item => item.state !== "stopped").map(item => ({ item, kind: source.kind, label: source.label })))
  const count = rows.filter(row => isActivePublication(row.item)).length
  return <WorkspaceCard title="Active tunnels">
    <RefreshStatus pageRead pending={pending} error={failed.length > 0}>
      {failed.length ? "Publication state unavailable: " + failed.map(source => source.label).join(", ") :
        pending ? "Checking publications…" : count === 0 ? "No active publications" : count + " active publications"}
    </RefreshStatus>
    {rows.length > 0 && <div className="divide-y">
      {rows.map(({ item, kind, label }) => <div key={kind + ":" + item.siteId} className="flex flex-wrap items-center justify-between gap-2 py-2">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-medium break-words">{item.siteName ?? item.siteId} <span className="text-xs font-normal text-muted-foreground">· {label}</span></p>
          <p className="text-xs text-muted-foreground">{statusLabel(item)}</p>
          {item.url && <p className="break-all text-xs text-muted-foreground">{item.url}</p>}
        </div>
        <Button variant="outline" size="icon" aria-label={"Manage publication for " + (item.siteName ?? item.siteId)}
          onClick={() => void navigate(kind === "node" ? nodeDetailPath(item.siteId) + "?tab=public-access" : kind === "python" ? "/projects?runtime=python&project=" + encodeURIComponent(item.siteId) + "&tab=public-access" : siteDetailPath(item.siteId, "Public access"))}><ExternalLink aria-hidden="true" /></Button>
      </div>)}
    </div>}
  </WorkspaceCard>
}

/** Static project and Cloudflare overview share one publication contract. */
export function StaticPublicAccessPanel({ siteId, siteName, running = false, disabled = false, refreshToken = 0, visible = true, kind = "site", nodeRead, pythonToken = "" }: {
  siteId?: string; siteName?: string; running?: boolean; disabled?: boolean
  refreshToken?: number; visible?: boolean; kind?: PublicationKind; nodeRead?: NodePublicationRead; pythonToken?: string
}) {
  const navigate = useNavigate()
  const { snapshot, foregroundPending, action, error, notice, read, zones, zonesPending, zonesError, readZones } = useStaticPublications(siteId, refreshToken, visible, kind, nodeRead, pythonToken)
  usePageReadPending(visible && foregroundPending)
  const blocked = foregroundPending || action !== null
  const item = snapshot?.publications[0]
  const active = item ? isActivePublication(item) : false
  const url = error ? null : item?.url
  const [mode, setMode] = React.useState<"quick" | "named">("quick")
  const [zoneId, setZoneId] = React.useState("")
  const [subdomain, setSubdomain] = React.useState("")
  const selectedMode = active ? (item?.named ? "named" : "quick") : mode
  const selectedZone = zones?.find(zone => zone.id === zoneId)
  const validSubdomain = subdomain === "" || /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(subdomain)
  const preview = selectedZone && validSubdomain ? "https://" + (subdomain ? subdomain.toLowerCase() + "." : "") + selectedZone.name : null
  const publishDisabled = selectedMode === "named" ? !snapshot?.named?.enabled || !preview : kind !== "site" && snapshot?.enabled !== true
  const canPublish = Boolean(siteId && visible && running && !disabled && !publishDisabled && item && !active && !blocked && !error)
  const confirmation = useActionConfirmation(JSON.stringify([siteId, siteName, item?.state, selectedMode, preview]), canPublish)
  const addressRef = React.useRef<HTMLSpanElement>(null)
  const setCopyMessage = useHostingToast("info")
  const notify = useHostingToast("warning")
  React.useEffect(() => { notify(notice) }, [notice, notify])
  React.useEffect(() => { setCopyMessage(null) }, [url, setCopyMessage])

  const copyLink = async () => {
    if (!url) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
        setCopyMessage("Link copied.", "success")
        return
      }
    } catch {
      // The private HTTP panel may not have the Clipboard API.
    }
    const address = addressRef.current
    const selection = window.getSelection()
    if (address && selection) {
      const range = document.createRange()
      range.selectNodeContents(address)
      selection.removeAllRanges()
      selection.addRange(range)
      try {
        if (typeof document.execCommand === "function" && document.execCommand("copy")) {
          selection.removeAllRanges()
          setCopyMessage("Link copied.", "success")
          return
        }
      } catch {
        // Leave the visible address selected for manual copying.
      }
      setCopyMessage("Address selected. Copy it manually (Ctrl+C or Cmd+C).")
      return
    }
    setCopyMessage("Copy unavailable. Select the address manually.")
  }

  if (!siteId) {
    const count = snapshot?.publications.filter(isActivePublication).length ?? 0
    return <WorkspaceCard title={kind === "node" ? "Public access · Node.js" : kind === "python" ? "Public access · Python" : "Public access"}>
      <RefreshStatus pageRead pending={false} error={Boolean(error)}>
        {error ?? (snapshot ? snapshot.named ? count + " active publications" : count + " of " + snapshot.limit + " active publications" : "Checking publication…")}
      </RefreshStatus>
      {!error && snapshot && snapshot.publications.length > 0 && <div className="divide-y">
        {snapshot.publications.map(publication => <div key={publication.siteId} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <div className="min-w-0 space-y-1">
            <p className="font-medium">{publication.siteName ?? publication.siteId}</p>
            <p className="text-xs text-muted-foreground">{statusLabel(publication)}</p>
            {publication.url && <p className="break-all text-xs text-muted-foreground">{publication.url}</p>}
          </div>
          <Button variant="outline" size="icon" aria-label={"Manage publication for " + (publication.siteName ?? publication.siteId)}
            onClick={() => void navigate(kind === "node" ? nodeDetailPath(publication.siteId) + "?tab=public-access" : kind === "python" ? "/projects?runtime=python&project=" + encodeURIComponent(publication.siteId) + "&tab=public-access" : siteDetailPath(publication.siteId, "Public access"))}><ExternalLink aria-hidden="true" /></Button>
        </div>)}
      </div>}
    </WorkspaceCard>
  }

  return <WorkspaceCard title={snapshot?.named ? "Public access" : "Public access · Quick Tunnel"} description={selectedMode === "named" ? "Permanent public HTTPS address on your domain." : "Temporary public HTTPS address."}>
    {snapshot?.named && !active && <div className="grid gap-3">
      <div className="space-y-2">
      <label htmlFor="publication-mode">Publication mode</label>
      <Select value={mode} onValueChange={value => {
        if (value !== "quick" && value !== "named") return
        setMode(value)
        if (value === "named" && !zones && !zonesPending) void readZones()
      }} disabled={blocked || Boolean(error)}>
        <SelectTrigger id="publication-mode" className="w-full"><SelectValue>{mode === "named" ? "Own domain" : "Temporary HTTPS"}</SelectValue></SelectTrigger>
        <SelectContent><SelectItem value="quick">Temporary HTTPS</SelectItem><SelectItem value="named" disabled={!snapshot.named.enabled}>Own domain</SelectItem></SelectContent>
      </Select>
      </div>
      {selectedMode === "named" && <>
        <div className="space-y-2">
        <label htmlFor="publication-domain">Cloudflare domain</label>
        <Select value={zoneId || null} onValueChange={value => setZoneId(value ?? "")} disabled={blocked || zonesPending || !zones?.length}>
          <SelectTrigger id="publication-domain" className="w-full"><SelectValue placeholder="Choose domain">{selectedZone?.name}</SelectValue></SelectTrigger>
          <SelectContent>{zones?.map(zone => <SelectItem value={zone.id} key={zone.id}>{zone.name}</SelectItem>)}</SelectContent>
        </Select>
        </div>
        <div className="space-y-2">
        <label htmlFor="publication-subdomain">Subdomain (optional)</label>
        <Input id="publication-subdomain" placeholder="Leave empty for root domain" value={subdomain} onChange={event => setSubdomain(event.target.value)} maxLength={63} disabled={blocked} aria-invalid={!validSubdomain} />
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-xs text-muted-foreground">Public address</p>
          <p className="break-all text-sm">{preview ?? "Choose a domain and enter a valid subdomain."}</p>
        </div>
        {zonesPending && <RefreshStatus pageRead pending>Reading domains…</RefreshStatus>}
        {zonesError && <p className="text-sm text-muted-foreground">Domain inventory unavailable. Check Services → Cloudflare.</p>}
        {zones && !zones.length && <p className="text-sm text-muted-foreground">Configure an account with domains in Services → Cloudflare.</p>}
      </>}
    </div>}
    {(selectedMode === "named" || error || action || (item && item.state !== "stopped")) && <RefreshStatus pageRead pending={selectedMode === "named" && action !== null} error={Boolean(error)}>
      {error ?? (action === "publish-public" ? (selectedMode === "named" ? "Publishing domain…" : "Starting tunnel…") :
        action === "unpublish-public" ? (selectedMode === "named" ? "Removing publication…" : "Stopping…") :
        item && item.state !== "stopped" ? statusLabel(item) : "")}
    </RefreshStatus>}
    {url && <>
      <div className="flex items-center gap-2 rounded-md border p-2">
        <span ref={addressRef} className="min-w-0 flex-1 break-all">{url}</span>
        <Button size="icon" variant="outline" aria-label="Copy link" onClick={() => void copyLink()}><Copy aria-hidden="true" /></Button>
      </div>
    </>}
    <div className="flex flex-wrap items-center gap-2" aria-busy={foregroundPending}>
      {!item && !error && <span className="sr-only" role="status">Checking publication…</span>}
      {url && <a href={url} target="_blank" rel="noopener noreferrer" className={buttonVariants()}>
        Open public site <ExternalLink aria-hidden="true" />
      </a>}
      {!active && (action !== "publish-public" || selectedMode === "named") && <Button
        disabled={blocked || disabled || publishDisabled || !running || !item || Boolean(error)}
        onClick={async () => {
          if (await confirmation.confirm({
            title: "Publish to Internet",
            description: "Publish the active release of " + (siteName ?? "this site") +
              (selectedMode === "named" ? " to the public Internet at " + preview + "? PocketHost will configure this hostname and its DNS record. Active release updates are public." : " to the public Internet? This is a temporary demo address; the address can change when republished. Active release updates are public."),
            confirmLabel: "Publish",
          })) void read("publish-public", false, selectedMode === "named" ? { zoneId, subdomain } : undefined)
        }}>Publish to Internet</Button>}
      {(active || (action === "publish-public" && selectedMode !== "named")) && <Button variant="outline"
        disabled={blocked || (kind !== "site" && disabled) || Boolean(error) || !item || item.state === "stopping" || (item.state === "unknown" && !item.named)}
        onClick={() => void read("unpublish-public", false, item?.named ? "named" : undefined)}>Unpublish</Button>}
    </div>
    {kind !== "site" && snapshot?.enabled === false && !active && <p className="text-xs text-muted-foreground">Public {kind === "node" ? "Node.js" : "Python"} hosting is not enabled on this panel.</p>}
    {active && <p className="text-xs text-muted-foreground">{item?.named ? "The domain stays reserved even if the application stops. Unpublish before removing the project." : kind !== "site" ? "Unpublish before changing or stopping the application runtime." : "Unpublish before stopping or restarting the site."}</p>}
    {confirmation.dialog}
  </WorkspaceCard>
}
