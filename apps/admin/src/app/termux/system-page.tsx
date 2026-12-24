import { Activity, Battery, Clock3, Cpu, HardDrive, ServerCog, Wifi } from "lucide-react"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { formatMemory } from "@/lib/format-memory"
import { formatUptime } from "@/lib/format-uptime"
import { useSystemData } from "./system-data"
import { systemViewData } from "./system-view-data"
import { Card, CardContent } from "@/components/ui/card"
import { SummaryCard } from "./system-summary-card"
import { SystemCharts } from "./system-charts"

export default function SystemPage() {
  const data = useSystemData()
  const view = systemViewData(data)
  const { host, loading, refresh } = data
  const {
    batteryPercent, batteryCharging, batteryTempC, dnsMs, dnsFailed,
    cpu, dnsReady, servicesRunning, servicesTotal, serviceUnknown, stoppedServices,
    lowStorage, lowBattery, active, bridgeState,
  } = view
  const hasMetrics = active || cpu !== null || host !== null || batteryPercent !== null || dnsReady

  return (
    <StandardPageLayout title="Dashboard" onRefresh={refresh} refreshDisabled={loading} refreshPending={loading || data.historyReading}>
      {!active && !host && <Card><CardContent><p role="status" className="text-muted-foreground text-sm">Termux measurements unavailable.</p></CardContent></Card>}
      {hasMetrics && <div data-testid="system-metrics" aria-busy={active} className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-4">
        <SummaryCard title="Android CPU"
          value={cpu === null ? null : cpu.toFixed(1) + "%"}
          icon={Cpu} loading={false} detail={bridgeState} />
        <SummaryCard title="Free RAM" value={host ? formatMemory(host.runtime.freeMemoryMiB) : null}
          icon={Activity} loading={active} detail={host ? "of " + formatMemory(host.runtime.totalMemoryMiB) : "Termux measurement unavailable"} />
        <SummaryCard title="Free storage" value={host?.runtime.storage ? formatMemory(host.runtime.storage.availableMiB) : null}
          icon={HardDrive} loading={active} detail={host?.runtime.storage ? (lowStorage ? "Low storage · " : "") + "of " + formatMemory(host.runtime.storage.totalMiB) : "Termux storage unavailable"} />
        <SummaryCard title="Services" value={servicesRunning === null || servicesTotal === null ? null : servicesRunning + " / " + servicesTotal}
          icon={ServerCog} loading={active} detail={host ? [stoppedServices ? stoppedServices + " stopped" : "", serviceUnknown ? "Some states unknown" : ""].filter(Boolean).join(" · ") : "Service inventory unavailable"} />
        <SummaryCard title="Battery" icon={Battery} loading={false}
          value={batteryPercent === null ? null : batteryPercent + "%"}
          detail={(lowBattery ? "Low battery · " : "") + (batteryCharging === true ? "Charging" : batteryCharging === false ? "Not charging" : "Charge state unavailable") +
            " · " + (batteryTempC === null ? "Temperature unknown" : batteryTempC.toFixed(1) + "°C")} />
        <SummaryCard title="Uptime" icon={Clock3} loading={active} detail=""
          value={host ? formatUptime(host.runtime.systemUptimeSeconds) : null} />
        <SummaryCard title="DNS" icon={Wifi} loading={false}
          value={dnsMs === null ? dnsFailed === true ? "Lookup failed" : null : dnsMs.toFixed(1) + " ms"}
          detail={dnsFailed === true ? "Fixed DNS lookup failed" : dnsReady ? "Termux lookup" : "Termux DNS reading unavailable"} />
      </div>}
      <SystemCharts data={data} view={view} />
    </StandardPageLayout>
  )
}
