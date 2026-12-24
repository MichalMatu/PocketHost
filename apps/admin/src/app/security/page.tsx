import { useCallback, useEffect, useRef, useState } from "react"
import { WorkspaceNavigation } from "@/components/workspace-navigation"
import { securityWorkspaceItems } from "@/config/management-workspaces"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ContentLoading } from "@/components/content-loading"
import { useActionConfirmation } from "@/components/action-confirmation"
import { HostingOwnerUnlock } from "./hosting-owner-unlock"
import { PanelAccountCard } from "./panel-account-card"
import { RemotePanelSettings } from "./remote-panel-settings"
import { panelAccessAllowed, usePanelAuth } from "./panel-auth-client"
import { refreshHostingSecurity, selectHostingPolicy, useHostingOwnerToken, type HostingSecurity } from "./hosting-session"

export default function SecurityPage() {
  const [status, setStatus] = useState<HostingSecurity | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const token = useHostingOwnerToken()
  const panelStatus = usePanelAuth()?.status
  const panelSession = panelAccessAllowed(panelStatus)
  const sequence = useRef(0)
  const refresh = useCallback(async () => {
    const current = ++sequence.current
    setLoading(true); setError("")
    try {
      const observed = await refreshHostingSecurity()
      if (current === sequence.current) setStatus(observed)
    } catch (cause) {
      if (current === sequence.current) {
        setStatus(null); setError(cause instanceof Error ? cause.message : "Hosting security unavailable")
      }
    } finally { if (current === sequence.current) setLoading(false) }
  }, [])
  useEffect(() => {
    void Promise.resolve().then(refresh)
    return () => { sequence.current++ }
  }, [refresh])
  const confirmation = useActionConfirmation(JSON.stringify([status, busy, loading]))
  const showHostingStatus = !panelSession || Boolean(error) || Boolean(status &&
    (!status.policyValid || !status.authorized || status.restartRequired || !status.nodeEnabled || !status.pythonEnabled))
  const next = status?.selectedMode === "trusted-lan" ? "protected" : "trusted-lan"
  return <StandardPageLayout title="Security" onRefresh={() => void refresh()}
    refreshDisabled={busy || loading} refreshPending={loading}>
    <WorkspaceNavigation label="Security sections" items={securityWorkspaceItems} active="/security" />
    <PanelAccountCard />
    <RemotePanelSettings />
    {showHostingStatus && <Card>
      <CardHeader><CardTitle><h2>Hosting access</h2></CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {loading && !status && <ContentLoading label="Loading hosting security…" />}
        {status && <>
          <div className="grid gap-2 text-sm sm:grid-cols-2">
            <span>Access mode</span><strong>{status.mode === "trusted-lan" ? "Trusted LAN" : "Protected"}</strong>
            <span>Node.js</span><span>{status.nodeEnabled ? "Enabled" : "Disabled"}</span>
            <span>Python</span><span>{status.pythonEnabled ? "Enabled" : "Disabled"}</span>
          </div>
          {!status.policyValid ? <p role="alert" className="text-sm text-destructive">Hosting policy requires host review.</p>
            : panelSession ? <p className="text-sm text-muted-foreground">{status.authorized ? (panelStatus?.loginRequired === false ? "Management uses development access." : "Management uses your administrator session.") : "Hosting access unavailable."}</p>
            : status.mode === "trusted-lan" ? <p className="text-sm text-muted-foreground">Hosting management is available without a token on the trusted private network.</p>
            : <>
              <p className="text-sm text-muted-foreground">{token ? "Owner access unlocked for Node.js and Python." : "Owner access applies to Node.js and Python."}</p>
              <HostingOwnerUnlock configured={status.configured} onChanged={value => {
                if (value) setStatus(value)
                else setStatus(current => current ? { ...current, authorized: false } : current)
              }} />
            </>}
          {status.restartRequired && <p role="status" className="text-sm">Selected: {status.selectedMode === "trusted-lan" ? "Trusted LAN" : "Protected"} · panel restart required.</p>}
          {!panelSession && status.localControl && status.policyValid && status.selectedMode !== "invalid" &&
            <Button variant="outline" disabled={busy || loading || (next === "protected" && !status.configured)}
              onClick={() => {
                const expected = status.selectedMode
                if (expected === "invalid" || busy || loading) return
                void (async () => {
                  if (!await confirmation.confirm({
                    title: "Change hosting access",
                    description: next === "trusted-lan" ? "Allow hosting management without a token on the trusted LAN after the panel restarts." : "Require the configured owner token after the panel restarts.",
                    confirmLabel: next === "trusted-lan" ? "Select Trusted LAN" : "Select Protected",
                    destructive: false,
                  })) return
                  setBusy(true); setError("")
                  try { setStatus(await selectHostingPolicy(expected, next)) }
                  catch (cause) { setError(cause instanceof Error ? cause.message : "Policy selection unconfirmed") }
                  finally { setBusy(false) }
                })()
              }}>{next === "trusted-lan" ? "Select Trusted LAN" : "Select Protected"}</Button>}
          {!panelSession && !status.localControl && <p className="text-sm text-muted-foreground">Access mode is selected on the host. This page does not change it through the LAN gateway.</p>}
        </>}
      </CardContent>
    </Card>}
    {confirmation.dialog}
  </StandardPageLayout>
}
