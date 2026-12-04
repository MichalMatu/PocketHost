import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { inventoryTableCellClass } from "@/components/inventory-table"
import { capabilityIds, type CapabilityReport } from "./capability-schema"

const names: Record<(typeof capabilityIds)[number], string> = {
  nodejs: "Node.js", python: "Python", php: "PHP", "php-fpm": "PHP-FPM",
  postgresql: "PostgreSQL", redis: "Redis", nginx: "Nginx", cloudflared: "Cloudflared",
  syncthing: "Syncthing", "proot-distro": "PRoot Distro", restic: "Restic",
  ttyd: "ttyd", cloudcmd: "Cloudcmd", "termux-api": "Termux:API",
}
const executableState = {
  detected: "Detected", "not-detected": "Not detected", unavailable: "Unavailable",
}
const packageState = {
  installed: "Installed", "not-recorded": "Not recorded", unknown: "Unknown",
  "not-applicable": "Not mapped",
}

export function CapabilityCatalog({ report, reading, failed }: {
  report: CapabilityReport | null
  reading: boolean
  failed: boolean
}) {
  const rows = new Map(report?.capabilities.map(item => [item.id, item]))
  const feedback = reading ? "Reading catalog…" :
    failed ? report ? "Last successful sample · refresh failed" : "Catalog unavailable" :
      report?.packageEvidence === "unavailable" ? "Package evidence unavailable" : "Service readiness unverified"
  return <Card>
    <CardHeader>
      <CardTitle><h2>Integration catalog</h2></CardTitle>
      <p role="status" aria-busy={reading} className="text-xs text-muted-foreground">{feedback}</p>
    </CardHeader>
    <CardContent>
      <table className="w-full table-fixed text-sm" aria-label="Integration catalog">
        <thead className="text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className={inventoryTableCellClass}>Integration</th>
            <th scope="col" className={inventoryTableCellClass}>Executable</th>
            <th scope="col" className={inventoryTableCellClass}>Package</th>
          </tr>
        </thead>
        <tbody>
          {capabilityIds.map(id => {
            const item = rows.get(id)
            return <tr key={id} className="border-b">
              <th scope="row" className="break-words px-3 py-2 text-left font-medium">{names[id]}</th>
              <td className="break-words px-3 py-2 text-xs">{item ? executableState[item.state] : "—"}</td>
              <td className="break-words px-3 py-2 text-xs">
                {item ? item.installedPackages.length ?
                  item.installedPackages.map(pkg => <div key={pkg.name}>{pkg.name} · {pkg.version}</div>) :
                  packageState[item.packageState] : "—"}
              </td>
            </tr>
          })}
        </tbody>
      </table>
    </CardContent>
  </Card>
}
