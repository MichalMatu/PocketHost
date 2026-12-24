import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { DashboardHistoryEvent } from "@/lib/dashboard-history-schema"
import { historyTime } from "./dashboard-history-time"

const eventLabels: Record<DashboardHistoryEvent["code"], string> = {
  "service-unavailable": "Service unavailable",
  "service-restored": "Service available again",
  "internet-down": "Internet check failed",
  "internet-restored": "Internet check recovered",
  "dns-down": "DNS lookup failed",
  "dns-restored": "DNS lookup recovered",
  "bridge-down": "Android bridge disconnected",
  "bridge-restored": "Android bridge reconnected",
  "system-rebooted": "Device restart detected",
  "battery-low": "Low battery",
  "battery-recovered": "Battery recovered",
  "storage-low": "Low free storage",
  "storage-recovered": "Free storage recovered",
  "collector-started": "Collector started",
  "owned-release-published": "Project release published",
  "owned-release-rolled-back": "Project release rolled back",
  "owned-backup-created": "Backup created",
  "owned-backup-restored": "Backup restored",
  "owned-service-restarted": "Managed service restarted",
}

const serviceLabels: Record<NonNullable<DashboardHistoryEvent["service"]>, string> = {
  tunnel: "Tunnel", ssh: "SSH", mqtt: "MQTT", "local-agent": "Local Agent",
}

export function RecentSystemEvents({ events, historyState }: {
  events: DashboardHistoryEvent[]
  historyState: "loading" | "ok" | "unavailable"
}) {
  const recent = events.filter(event => event.code !== "collector-started").reverse().slice(0, 7)
  const today = new Date().toDateString()

  return <Card className="xl:col-span-2">
    <CardHeader>
      <CardTitle>Recent system events</CardTitle>
      <CardDescription>{historyState === "unavailable" && recent.length
        ? "Last known events · history unavailable"
        : "State changes and project operations · retained up to 7 days"}</CardDescription>
    </CardHeader>
    <CardContent>
      {recent.length ? (
        <ul className="space-y-2 text-sm" aria-label="Recent system events">
          {recent.map((event, index) => (
            <li key={event.observedAt + event.code + event.service + index}
              className="flex items-center justify-between gap-4 border-b border-border/50 pb-2 last:border-b-0 last:pb-0">
              <span>{eventLabels[event.code]}{event.service ? " · " + serviceLabels[event.service] : ""}</span>
              <time dateTime={event.observedAt} title={new Date(event.observedAt).toLocaleString()}
                className="text-muted-foreground shrink-0 text-xs tabular-nums">
                {historyTime(event.observedAt, new Date(event.observedAt).toDateString() === today ? "1h" : "24h", true)}
              </time>
            </li>
          ))}
        </ul>
      ) : <p className="text-muted-foreground text-sm">
        {historyState === "ok" ? "No recorded state changes in this window." :
          historyState === "loading" ? "Loading recent events…" : "Event history unavailable."}
      </p>}
    </CardContent>
  </Card>
}
