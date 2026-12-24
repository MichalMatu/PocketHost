import { ContentLoading } from "@/components/content-loading"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { ControlPlaneDiagnostic } from "@/lib/control-plane-schema"
import { formatAgentDuration, formatAgentTime } from "@/lib/local-agent-time"

const short = (value: string | null) => value ? value.slice(0, 12) : "Unverified"
const ownerReason: Record<string, string> = {
  unavailable: "Owner evidence unavailable",
  "invalid-owner": "Invalid owner record",
  "untrusted-checkout": "Checkout validation failed",
  "invalid-process": "Process identity unverified",
  "invalid-source": "Source revision unverified",
}
type Runit = ControlPlaneDiagnostic["localAgent"]["runit"]
const status = (data: Runit) => data.state + (data.uptimeSeconds === null
  ? "" : " · " + formatAgentDuration(data.uptimeSeconds))

export function ControlPlanePanel({
  data, loading, error, embedded = false,
}: {
  data: ControlPlaneDiagnostic | null
  loading: boolean
  error: boolean
  embedded?: boolean
}) {
  const agent = data?.localAgent
  const host = data?.pocketHost
  const owner = host?.owner
  const evidence = owner?.revisionEvidence
  const header = <div className="flex flex-wrap items-center justify-between gap-2">
    <h3 className="text-base font-medium">Diagnostics</h3>
    {data && <span className="text-xs font-normal text-muted-foreground">Snapshot: {formatAgentTime(data.observedAt)}</span>}
  </div>
  const content = <>
    {loading && <p role="status" className="sr-only">Reading control-plane diagnostics…</p>}
    {loading && !data && <ContentLoading rows={2} />}
    {error && <p role="status" className="text-sm text-muted-foreground">
      Control-plane diagnostics unavailable.{data ? " Last sample shown." : ""}
    </p>}
    {agent && host && owner && evidence && <>
      <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
        <div className="min-w-0 rounded-md border p-3 space-y-2">
          <h3 className="font-medium">Services</h3>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Local Agent</p>
            <p>Runit: <span className="font-medium">{status(agent.runit)}</span></p>
            <p>STOP marker: {agent.intake === "stop-absent" ? "absent" : agent.intake === "stop-present" ? "present" : "unverified"}</p>
          </div>
          <div className="space-y-1 border-t pt-2">
            <p className="text-xs text-muted-foreground">PocketHost</p>
            <p>Runit: <span className="font-medium">{status(host.runit)}</span></p>
            <p>Watchdog: {status(host.watch)}</p>
            <p>Ownership: {owner.state === "verified" ? "verified" : ownerReason[owner.reason ?? ""] ?? "unverified"}
              {owner.pid !== null && <> · PID {owner.pid}</>}</p>
          </div>
        </div>
        <div className="min-w-0 rounded-md border p-3 space-y-2">
          <h3 className="font-medium">Local task spool</h3>
          <div className="grid grid-cols-2 gap-3">
            <div><p className="text-xs text-muted-foreground">Claims</p><p className="font-medium tabular-nums">{agent.claims ?? "Unverified"}</p></div>
            <div><p className="text-xs text-muted-foreground">Results</p><p className="font-medium tabular-nums">{agent.spooled ?? "Unverified"}</p></div>
            <div><p className="text-xs text-muted-foreground">Missing spools</p><p className="font-medium tabular-nums">{agent.unspooledClaims ?? "Unverified"}</p></div>
            <div><p className="text-xs text-muted-foreground">Orphan spools</p><p className="font-medium tabular-nums">{agent.orphanSpools ?? "Unverified"}</p></div>
          </div>
          <div className="border-t pt-2 space-y-1">
            <p>Last local result: <strong>{agent.lastResult}</strong></p>
            {agent.lastResultAt && <p className="text-xs text-muted-foreground">{formatAgentTime(agent.lastResultAt)}</p>}
          </div>
          {(agent.unspooledClaims === null || agent.unspooledClaims > 0) && <p className="text-xs text-muted-foreground">Missing spools may indicate ongoing or interrupted work. Never auto-replay.</p>}
        </div>
        <div className="min-w-0 rounded-md border p-3 space-y-2 md:col-span-2 xl:col-span-1">
          <h3 className="font-medium">Source revision</h3>
          <div className="space-y-1">
            <p>Checkout HEAD: <code>{short(owner.checkoutSha)}</code></p>
            <p>Startup revision: <strong>{owner.revision}</strong></p>
            {owner.revision !== "match" && <p>Recorded startup SHA: <code>{short(owner.markerSha)}</code></p>}
            <p>Owner records: {owner.markerAgreement}</p>
            {owner.markerAgreement !== "match" && <p>Gateway marker SHA: <code>{short(owner.gatewaySha)}</code></p>}
            <p>Checkout: {owner.checkoutClean === null ? "unverified" : owner.checkoutClean ? "clean" : "modified"}</p>
            {evidence.state !== "same" && <p>Git history: {evidence.state}</p>}
            {evidence.changedFiles !== null && <p>Files changed: {evidence.changedFiles}</p>}
            {evidence.areas && evidence.changedFiles !== null && evidence.changedFiles > 0 && <p className="text-xs text-muted-foreground">
              {Object.entries(evidence.areas).filter(([, count]) => count > 0).map(([area, count]) => (({ adminUI: "Admin UI", hostBackend: "Host", tests: "Tests", docs: "Docs", other: "Other" } as Record<string, string>)[area] ?? area) + ": " + count).join(" · ")}
            </p>}
          </div>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Read-only local snapshot · remote delivery and loaded JavaScript not verified.</p>
    </>}
  </>
  if (embedded) return <section className="space-y-3">{header}{content}</section>
  return <Card>
    <CardHeader><CardTitle>{header}</CardTitle></CardHeader>
    <CardContent className="space-y-3 text-sm">{content}</CardContent>
  </Card>
}
