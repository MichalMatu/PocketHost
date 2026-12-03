import { RefreshStatus } from "@/components/refresh-status"
import { ContentLoading } from "@/components/content-loading"
import * as React from "react"
import { ShieldCheck } from "lucide-react"
import { WorkspaceNavigation } from "@/components/workspace-navigation"
import { settingsWorkspaceItems } from "@/config/management-workspaces"
import { StandardPageLayout, pageActionClass } from "@/components/layouts/standard-page-layout"
import { Field, FieldLabel } from "@/components/ui/field"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  parseNetworkAccessStatus, type NetworkAccessStatus,
} from "@/lib/network-access-schema"

const endpoint = "/api/v1/network-access"
const readUnavailable = "LAN settings unavailable."

async function getStatus(signal?: AbortSignal): Promise<NetworkAccessStatus> {
  const boundedSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(10_000)])
    : AbortSignal.timeout(10_000)
  const response = await fetch(endpoint, { cache: "no-store", credentials: "same-origin", signal: boundedSignal })
  if (!response.ok) throw new Error("Network settings unavailable on this panel version")
  const value: unknown = await response.json()
  return parseNetworkAccessStatus(value)
}

export default function NetworkAccessPage() {
  const [status, setStatus] = React.useState<NetworkAccessStatus | null>(null)
  const [bind, setBind] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [reading, setReading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const activeRead = React.useRef<AbortController | null>(null)
  const refresh = React.useCallback(async () => {
    // Invalidate older snapshots; a slow GET cannot restore stale LAN controls.
    activeRead.current?.abort()
    const controller = new AbortController()
    activeRead.current = controller
    setReading(true)
    setError(null)
    try {
      const next = await getStatus(controller.signal)
      if (controller.signal.aborted) return
      setStatus(next)
      setBind(previous => next.interfaces.some(item => item.address === previous)
        ? previous : (next.bind ?? next.interfaces[0]?.address ?? ""))
    } catch {
      if (!controller.signal.aborted)
        setError(readUnavailable)
    } finally {
      if (activeRead.current === controller) { activeRead.current = null; setReading(false) }
    }
  }, [])
  React.useEffect(() => {
    let cancelled = false
    void Promise.resolve().then(() => { if (!cancelled) void refresh() })
    return () => {
      cancelled = true
      activeRead.current?.abort()
      activeRead.current = null
    }
  }, [refresh])
  const change = async (enabled: boolean) => {
    if (busy || reading || error || !status) return
    // A pending read is not allowed to overwrite the independent POST readback.
    activeRead.current?.abort()
    activeRead.current = null
    setStatus(null)
    setBusy(true)
    setError(null)
    try {
      const response = await fetch(endpoint + (enabled ? "/enable" : "/disable"), {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "X-PocketHost-Intent": "lan-control",
          ...(enabled ? { "X-PocketHost-Lan-Bind": bind } : {}),
        },
      })
      if (!response.ok) throw new Error("Gateway could not be changed. An older PocketHost gateway may already own these ports.")
      const value: unknown = await response.json()
      const acknowledged = parseNetworkAccessStatus(value)
      const observed = await getStatus()
      // A successful POST is not proof that the owned gateway retained its
      // requested bind. Read back the independent current session state.
      const matches = (state: NetworkAccessStatus) =>
        state.enabled === enabled && (enabled ? state.bind === bind : state.bind === null)
      if (!matches(acknowledged) || !matches(observed))
        throw new Error("LAN gateway state did not match its requested policy")
      setStatus(observed)
    } catch {
      setError("Gateway change result unconfirmed. Inspect the current LAN state before retrying.")
      try { setStatus(await getStatus()) } catch { setStatus(null) }
    } finally {
      setBusy(false)
    }
  }
  return (
    <StandardPageLayout title="Network Access" refreshDisabled={busy} refreshPending={reading} onRefresh={() => void refresh()}>
    <WorkspaceNavigation label="Settings sections" items={settingsWorkspaceItems} active="/settings/network" />
        <Card>
          <CardHeader>
            <CardTitle><h2>Admin network access</h2></CardTitle>
            <CardDescription>
              Admin always stays on 127.0.0.1:8787. Home LAN uses one exact private phone address and dedicated ports 18878/18879.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <Badge variant="outline"><ShieldCheck className="size-3" /> {!status
                ? "LAN mode unverified"
                : status.mode === "auto" ? "Private LAN auto-starts with PocketHost" : "Manual LAN startup"}</Badge>
              <Badge variant="secondary">{!status
                ? "Gateway state unverified" : status.enabled ? "Home LAN enabled" : "Managed gateway off"}</Badge>
            </div>
            <RefreshStatus pageRead={!busy} pending={reading || busy} error={Boolean(error && error !== readUnavailable)}>
              {error ? error + (status ? " Last sample shown; controls locked." : "") : reading ? <span className="sr-only">Reading network interfaces…</span> : busy ? "Checking gateway change…" : "Network settings verified."}
            </RefreshStatus>
            {!status && (reading || busy) && <ContentLoading rows={1} />}
            {status?.health && (
                  <p className="text-muted-foreground text-xs" aria-label="Owned gateway observation">
                    Owned gateway: {status.health.state}
                    {" · Recovery count: "}{status.health.recoveryCount}
                    {" · Startup failures: "}{status.health.startupFailures}.
                    {status.health.lastError && <> Last issue: {status.health.lastError}.</>}
                    {" This is a session observation, not Android boot verification."}
                  </p>
                )}
                <Field>
                  <FieldLabel htmlFor="network-bind">Phone Wi-Fi address</FieldLabel>
                  <select id="network-bind" className="h-8 max-w-sm rounded-lg border border-input bg-background px-2.5 text-sm"
                    value={bind} disabled={busy || reading || Boolean(error) || !status || status.enabled} onChange={(event) => setBind(event.target.value)}>
                    {!status && <option value="">{reading || busy ? "Checking interfaces…" : "Interfaces unavailable"}</option>}
                    {status && status.interfaces.length === 0 && <option value="">No eligible private interface</option>}
                    {status?.interfaces.map((item) => (
                      <option key={item.name + item.address} value={item.address}>{item.name} · {item.address}</option>
                    ))}
                  </select>
                </Field>
                <div className="flex flex-wrap gap-2">
                  <Button className={pageActionClass} disabled={busy || reading || Boolean(error) || !status || status.enabled || !bind} onClick={() => void change(true)}>Enable Home LAN</Button>
                  <Button variant="outline" className={pageActionClass} disabled={busy || reading || Boolean(error) || !status?.enabled} onClick={() => void change(false)}>Disable Home LAN</Button>
                </div>
                {status?.adminUrl && (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span>Admin:</span>
                    <a className={buttonVariants({ variant: "link", size: "lg", className: "underline" })}
                      href={status.adminUrl} target="_blank" rel="noreferrer">{status.adminUrl}</a>
                  </div>
                )}
                {status?.siteUrl && (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span>Demo:</span>
                    <a className={buttonVariants({ variant: "link", size: "lg", className: "underline" })}
                      href={status.siteUrl} target="_blank" rel="noreferrer">{status.siteUrl}</a>
                  </div>
                )}
            <p className="text-muted-foreground text-xs">
              Only a gateway started by this panel session can be disabled here. An older separately started gateway is not managed or stopped by these buttons.
              LAN has no login and uses unencrypted HTTP: use only on your trusted private Wi-Fi, never on guest networks or with router port forwarding.
              Switching the panel off or restarting it closes only its own gateway; it does not change any other Termux services.
            </p>
          </CardContent>
        </Card>
    </StandardPageLayout>
  )
}
