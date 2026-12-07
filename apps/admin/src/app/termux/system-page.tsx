import { Activity, Battery, Clock3, Cpu, HardDrive, ServerCog, Wifi } from "lucide-react"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { formatMemory } from "@/lib/format-memory"
import { formatUptime } from "@/lib/format-uptime"
import { useSystemData } from "./system-data"
import { systemViewData } from "./system-view-data"
import { SummaryCard } from "./system-summary-card"
import { SystemCharts } from "./system-charts"

export default function SystemPage() {
  const data = useSystemData()
  const view = systemViewData(data)
  const { host, loading, refresh } = data
  const {
    batteryPercent, batteryCharging, batteryTempC, dnsMs, dnsFailed,
    cpu, dnsReady, servicesRunning, serviceUnknown, stoppedServices,
    lowStorage, lowBattery, active, bridgeState,
  } = view
  const hasMetrics = active || cpu !== null || host !== null
  const hasDeviceStatus = active || host !== null || batteryPercent !== null || dnsReady

  return (
    <StandardPageLayout title="Dashboard" onRefresh={refresh} refreshDisabled={loading} refreshPending={loading || data.historyReading}>
      {!active && !host && <p role="status" className="text-muted-foreground text-sm">Termux measurements unavailable.</p>}
      {hasMetrics && <div data-testid="system-metrics" aria-busy={active} className="grid grid-cols-2 gap-4 md:gap-6 xl:grid-cols-4">
        <SummaryCard title="Android CPU"
          value={cpu === null ? null : cpu.toFixed(1) + "%"}
          icon={Cpu} loading={active} detail={active ? "Checking Android source…" : bridgeState} />
        <SummaryCard title="Available RAM" value={host ? formatMemory(host.runtime.freeMemoryMiB) : null}
          icon={Activity} loading={active} detail={host ? "of " + formatMemory(host.runtime.totalMemoryMiB) + " · system-wide" : "Termux measurement unavailable"} />
        <SummaryCard title="Termux storage" value={host?.runtime.storage ? formatMemory(host.runtime.storage.availableMiB) : null}
          icon={HardDrive} loading={active} detail={host?.runtime.storage ? (lowStorage ? "Low storage · " : "") + "of " + formatMemory(host.runtime.storage.totalMiB) : "Termux storage unavailable"} />
        <SummaryCard title="Observed services" value={servicesRunning === null ? null : servicesRunning + " / " + host!.services.length}
          icon={ServerCog} loading={active} detail={host ? [stoppedServices ? stoppedServices + " stopped · check Services" : "Observed runit units", serviceUnknown ? "Some states unknown" : ""].filter(Boolean).join(" · ") : "Service inventory unavailable"} />
      </div>}

      {hasDeviceStatus && <div className="grid grid-cols-2 gap-4 md:gap-6 sm:grid-cols-3" data-testid="device-status">
        <SummaryCard title="Battery · Termux:API / sysfs" icon={Battery} loading={active}
          value={batteryPercent === null ? null : batteryPercent + "%"}
          detail={(lowBattery ? "Low battery · " : "") + (batteryCharging === true ? "Charging" : batteryCharging === false ? "Not charging" : "Charge state unavailable") +
            " · " + (batteryTempC === null ? "Temperature not provided" : batteryTempC.toFixed(1) + "°C")} />
        <SummaryCard title="Device uptime" icon={Clock3} loading={active}
          value={host ? formatUptime(host.runtime.systemUptimeSeconds) : null} detail="Since device boot" />
        <SummaryCard title="DNS · Termux" icon={Wifi} loading={active}
          value={dnsMs === null ? dnsFailed === true ? "Lookup failed" : null : dnsMs.toFixed(1) + " ms"}
          detail={dnsFailed === true ? "Fixed DNS lookup failed" : dnsReady ? "Fixed DNS lookup successful" : "Termux DNS reading unavailable"} />
      </div>}
      <SystemCharts data={data} view={view} />
    </StandardPageLayout>
  )
}
