import { Activity, Battery, Clock3, Cpu, HardDrive, ServerCog, Wifi } from "lucide-react"
import { Link } from "react-router-dom"
import { StandardPageLayout, pageActionClass } from "@/components/layouts/standard-page-layout"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatMemory } from "@/lib/format-memory"
import { formatUptime } from "@/lib/format-uptime"
import { useSystemData } from "./system-data"
import { systemViewData } from "./system-view-data"
import { SummaryCard } from "./system-summary-card"
import { SystemCharts, clock } from "./system-charts"

export default function SystemPage() {
  const data = useSystemData()
  const view = systemViewData(data)
  const { host, bridge, sampledAt, loading, refresh } = data
  const {
    collectorLabel, batteryPercent, batteryCharging, batteryTempC, dnsMs, dnsFailed,
    alerts, companionReady, cpu, androidTrafficReady, dnsReady, servicesRunning,
    serviceUnknown, active, bridgeState,
  } = view

  return (
    <StandardPageLayout title="Dashboard" onRefresh={refresh} refreshDisabled={loading}>
      <div data-testid="system-metrics" aria-busy={active} className="grid grid-cols-2 gap-4 md:gap-6 xl:grid-cols-4">
        <SummaryCard title="Android CPU"
          value={cpu === null ? null : cpu.toFixed(1) + "%"}
          icon={Cpu} loading={active} detail={cpu === null ? bridgeState : ""} />
        <SummaryCard title="Available RAM" value={host ? formatMemory(host.runtime.freeMemoryMiB) : null}
          icon={Activity} loading={active} detail={host ? "of " + formatMemory(host.runtime.totalMemoryMiB) + " · system-wide" : "Termux measurement unavailable"} />
        <SummaryCard title="Termux storage" value={host?.runtime.storage ? formatMemory(host.runtime.storage.availableMiB) : null}
          icon={HardDrive} loading={active} detail="Free on the Termux home filesystem" />
        <SummaryCard title="Observed services" value={servicesRunning === null ? null : servicesRunning + " / " + host!.services.length}
          icon={ServerCog} loading={active} detail={serviceUnknown ? "Some states unknown · read-only" : "Observed runit units · read-only"} />
      </div>

      <div className="grid grid-cols-2 gap-4 md:gap-6 sm:grid-cols-3" data-testid="device-status">
        <SummaryCard title="Battery · Termux:API / sysfs" icon={Battery} loading={active}
          value={batteryPercent === null ? null : batteryPercent + "%"}
          detail={(batteryCharging === true ? "Charging" : batteryCharging === false ? "Not charging" : "Charge state unavailable") +
            " · " + (batteryTempC === null ? "Temperature not provided" : batteryTempC.toFixed(1) + "°C")} />
        <SummaryCard title="Device uptime" icon={Clock3} loading={active}
          value={formatUptime(host?.runtime.systemUptimeSeconds ?? null)} detail="Since device boot" />
        <SummaryCard title="DNS · Termux" icon={Wifi} loading={active} className="col-span-2 sm:col-span-1"
          value={dnsMs === null ? dnsFailed === true ? "Lookup failed" : null : dnsMs.toFixed(1) + " ms"}
          detail={dnsFailed === true ? "Fixed DNS lookup failed" : dnsReady ? "Fixed DNS lookup successful" : "Termux DNS reading unavailable"} />
      </div>
      <Card>
        <CardHeader><CardTitle><h2>Monitoring status</h2></CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" role="status"
            aria-label="Monitoring source availability">
            <Badge variant="outline">{active ? "Termux checking" : host ? "Termux online" : "Termux unavailable"}</Badge>
            <Badge variant="outline">{collectorLabel}</Badge>
            {sampledAt && <span className="tabular-nums">Checked {clock(sampledAt)}</span>}
          </div>
          <div className="space-y-1 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">
              {companionReady ? "Enhanced monitoring · Companion + Shizuku" : "Basic monitoring · Termux"}
            </p>
            {!companionReady && <>
              <p>{active ? "Checking Android source…" : bridge === null ? "Companion status API unavailable." :
                !bridge.connected ? "PocketHost Companion disconnected." :
                !bridge.authorized ? "Shizuku authorization required." :
                "Authorized Companion reading not fresh."}
                {" "}Android-only readings are hidden, not treated as host failures.</p>
              <Link to="/shizuku" className={buttonVariants({ variant: "outline", className: pageActionClass })}>Android &amp; Shizuku settings</Link>
            </>}
            {companionReady && (cpu === null || !androidTrafficReady) &&
              <p>Some Android readings are unavailable; their charts are hidden.</p>}
          </div>
          <div role="status" aria-label="Active health alerts" className="flex flex-wrap gap-2">
            {alerts.length ? alerts.map(item => <Badge key={item} variant="outline" className="h-auto whitespace-normal">{item}</Badge>) :
              <span className="text-sm text-muted-foreground">{active ? "Checking readings…" : "No alerts in available readings."}</span>}
          </div>
        </CardContent>
      </Card>
      <SystemCharts data={data} view={view} />
    </StandardPageLayout>
  )
}
