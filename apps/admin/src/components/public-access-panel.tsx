import { RefreshStatus } from "@/components/refresh-status"
import { siteDetailPath } from "@/app/sites/site-route"
import * as React from "react"
import { Link } from "react-router-dom"
import { z } from "zod"
import { Button, buttonVariants } from "@/components/ui/button"
import { WorkspaceCard } from "@/components/project-workspace"
import { useActionConfirmation } from "@/components/action-confirmation"

const publicationSchema = z.object({
  publication: z.object({
    siteId: z.string().regex(/^site-[a-f0-9]{32}$/).nullable(),
    state: z.enum(["stopped", "starting", "url-assigned", "stopping", "failed", "unknown"]),
    url: z.string().regex(/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.trycloudflare\.com$/).nullable(),
    reason: z.string().max(80).nullable(),
  }).strict().refine(value => (value.state === "url-assigned") === (value.url !== null) &&
    (value.siteId !== null || value.state === "stopped")),
}).strict()

type Publication = z.infer<typeof publicationSchema>["publication"]

/** Both views read the same server-owned session. Opening the disclosure never publishes. */
export function PublicAccessPanel({ siteId, siteName, running = false, disabled = false, standalone = false, refreshToken, visible = true }: {
  siteId?: string; siteName?: string; running?: boolean; disabled?: boolean; standalone?: boolean
  refreshToken?: number; visible?: boolean
}) {
  const [publication, setPublication] = React.useState<Publication | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [mutating, setMutating] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [copyMessage, setCopyMessage] = React.useState<string | null>(null)
  const inFlight = React.useRef(false)
  const addressRef = React.useRef<HTMLAnchorElement>(null)
  const read = React.useCallback(async (action?: "publish-public" | "unpublish-public", target?: string) => {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setMutating(Boolean(action))
    setError(null)
    setCopyMessage(null)
    try {
      const response = await fetch("/api/v1/sites/" + (action ? target + "/" + action : "publication"), {
        method: action ? "POST" : "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal: AbortSignal.timeout(action ? 25000 : 10000),
        ...(action ? { headers: { "X-PocketHost-Intent": "public-static" } } : {}),
      })
      if (!response.ok) throw new Error("unavailable")
      const result = publicationSchema.parse(await response.json()).publication
      if (action && result.siteId !== target) throw new Error("mismatched publication")
      setPublication(result)
    } catch {
      setPublication(null)
      setError("Publication state unavailable. Refresh before another action.")
    } finally {
      inFlight.current = false
      setBusy(false)
      setMutating(false)
    }
  }, [])
  React.useEffect(() => {
    let current = true
    if (refreshToken !== undefined && visible) void Promise.resolve().then(() => {
      if (current) return read()
    })
    return () => { current = false }
  }, [read, refreshToken, visible])

  const active = publication !== null && !["stopped", "failed"].includes(publication.state)
  const matching = publication !== null && (!siteId || publication.siteId === siteId)
  const url = matching ? publication?.url : null
  const canPublish = Boolean(siteId && visible && running && !disabled && publication && !active && !busy && !error)
  const confirmation = useActionConfirmation(JSON.stringify([siteId, siteName, publication?.state]), canPublish)

  const copyLink = async () => {
    if (!url) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
        setCopyMessage("Link copied.")
        return
      }
    } catch {
      // Private HTTP LAN pages may not have access to the Clipboard API.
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
          setCopyMessage("Link copied.")
          return
        }
      } catch {
        // Keep the visible address selected for manual copying.
      }
      setCopyMessage("Address selected. Copy it manually (Ctrl+C or Cmd+C).")
      return
    }
    setCopyMessage("Copy unavailable. Select the address manually.")
  }

  const refresh = refreshToken === undefined ? <Button variant="outline" disabled={busy} onClick={() => void read()}>
    Refresh publication
  </Button> : undefined
  if (!siteId && standalone) return <WorkspaceCard title="Public access" action={refresh}>
    <RefreshStatus pageRead={refreshToken !== undefined && !mutating} pending={busy} error={Boolean(error)}>
      {error ?? (busy ? "Checking publication…" : !publication ? (refreshToken === undefined ? "Not checked" : "Checking publication…") : publication.state === "stopped" ? "Not published" : publication.state === "url-assigned" ? "URL assigned · public reachability unverified" : publication.state === "unknown" ? "Stop unconfirmed · new publication blocked" : publication.state)}
    </RefreshStatus>
    {active && publication?.siteId && <Link to={siteDetailPath(publication.siteId, "Public access")}
      className={buttonVariants({ variant: "outline" })}>Open website publication</Link>}
  </WorkspaceCard>
  const content = <>
      <p className="text-xs text-muted-foreground">
        Temporary HTTPS address, no account required. Intended for demos, not production.
        The address can change when republished. Active release updates are public;
        unpublish before stopping or restarting the site.
      </p>
      <RefreshStatus pageRead={refreshToken !== undefined && !mutating} pending={busy} error={Boolean(error)}>
        {error ?? (busy ? "Checking publication…" : !publication ?
          (refreshToken === undefined ? "Publication state not checked." : "Checking publication…") :
          active && !matching ? "Another site has an active publication." :
          publication.state === "url-assigned" ? "URL assigned · public reachability not verified" :
          publication.state === "starting" ? "Starting · refresh for the address" :
          publication.state === "unknown" ? "Stop unconfirmed · new publication blocked" :
          publication.state === "failed" ? "Publication failed" :
          publication.state === "stopping" ? "Stopping" : "Not published")}
      </RefreshStatus>
      {url && <div className="grid gap-2">
        <a ref={addressRef} href={url} target="_blank" rel="noopener noreferrer"
          className="break-all underline">{url}</a>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => void copyLink()}>Copy link</Button>
          {copyMessage && <p role="status" className="text-xs">{copyMessage}</p>}
        </div>
      </div>}
      <div className="flex flex-wrap gap-2">
        {!standalone && refresh}
        {siteId && <Button
          disabled={busy || disabled || !running || !publication || active}
          onClick={async () => {
            if (await confirmation.confirm({
              title: "Publish to Internet",
              description: "Publish the active release of " + (siteName ?? "this site") + " to the public Internet?",
              confirmLabel: "Publish",
            })) void read("publish-public", siteId)
          }}>Publish to Internet</Button>}
        {active && matching && publication?.siteId && <Button variant="outline"
          disabled={busy || publication.state === "stopping" || publication.state === "unknown"}
          onClick={() => {
            if (publication.siteId) void read("unpublish-public", publication.siteId)
          }}>Unpublish</Button>}
      </div>
      {confirmation.dialog}
      {!siteId && active && publication?.siteId && <Link to={siteDetailPath(publication.siteId, "Public access")}
        className={buttonVariants({ variant: "link", className: "w-fit" })}>Open website publication</Link>}
  </>
  if (standalone) return <WorkspaceCard title="Public access · Quick Tunnel" action={refresh}>
    {content}
  </WorkspaceCard>
  return <details className="rounded-md border p-3"
    onToggle={event => { if (event.currentTarget.open) void read() }}>
    <summary className="cursor-pointer text-sm font-medium">Public access · Quick Tunnel</summary>
    <div className="grid gap-3 pt-3 text-sm">{content}</div>
  </details>
}
