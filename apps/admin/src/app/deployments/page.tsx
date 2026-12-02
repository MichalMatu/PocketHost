import { siteDetailPath } from "@/app/sites/site-route"
import { nodeDetailPath } from "@/app/projects/node-route"
import { HostingLoading } from "@/components/hosting-loading"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { InventoryCard, InventoryList, InventoryRow } from "@/components/inventory-card"
import { useHostingInventory, displayStatus, type Inventory } from "@/lib/use-hosting-inventory"

function shortRelease(id: string | null): string {
  return id ? id.slice(0, 12) + "…" : "none"
}

function localTime(value: string): string {
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? new Date(parsed).toLocaleString() : value
}

function statusText<T>(inventory: Inventory<T>, disabled: string) {
  if (inventory.status === "loading") return inventory.previousStatus
    ? "Refreshing · previous inventory" : "Checking live inventory…"
  if (inventory.status === "disabled") return disabled
  if (inventory.status === "unavailable") return "Status unavailable — retry Refresh"
  return inventory.items.length + (inventory.items.length === 1 ? " project" : " projects")
}

function releaseLabel(release: string | null) {
  return release ? "Active release" : "No active release"
}

type HistoryEntry = { at: string; action: string; release: string; from?: string | null }

function RecentDeployments({ name, history }: { name: string; history: HistoryEntry[] }) {
  if (!history.length) return <p className="text-muted-foreground text-xs">No deployment history.</p>
  return <ol className="space-y-1 text-xs" aria-label={"Deployment history for " + name}>
    {history.slice(0, 3).map((entry, i) => <li key={entry.at + i} className="flex flex-wrap gap-x-2 gap-y-1">
      <time dateTime={entry.at} className="text-muted-foreground">{localTime(entry.at)}</time>
      <span>{entry.action}</span>
      <span className="text-muted-foreground" title={entry.release}>
        {entry.from !== undefined ? (entry.from ? shortRelease(entry.from) : "new") + " → " : ""}
        {shortRelease(entry.release)}
      </span>
    </li>)}
  </ol>
}

export default function DeploymentsPage() {
  const { staticInventory, nodeInventory, refresh, loading } = useHostingInventory()
  return <StandardPageLayout title="Deployments" refreshDisabled={loading} onRefresh={refresh}>
    <div className="grid gap-4 lg:grid-cols-2">
      <InventoryCard headingId="static-deployments-heading" title="Static sites"
        statusLabel="Static deployment status" status={statusText(staticInventory, "Static hosting is not enabled on this panel.")}
        loading={staticInventory.status === "loading"} manageTo="/sites" manageLabel="Manage static sites">
        {staticInventory.status === "unavailable" && <p role="alert" className="text-destructive text-sm">{staticInventory.error}</p>}
        {displayStatus(staticInventory) === "loading" && <HostingLoading rows={staticInventory.items.length} />}
        {displayStatus(staticInventory) === "enabled" && (staticInventory.items.length === 0
          ? <p className="text-muted-foreground text-sm">No static sites yet.</p>
          : <InventoryList>{staticInventory.items.map(site => <InventoryRow key={site.id} name={site.name}
              to={siteDetailPath(site.id, "Versions")} state={site.state} logsTo={siteDetailPath(site.id, "Logs")}
              details={<RecentDeployments name={site.name} history={site.history.map(entry => ({
                at: entry.at, action: entry.action, release: entry.to, from: entry.from,
              }))} />}>
              <span title={site.activeRelease ?? undefined}>{releaseLabel(site.activeRelease)}</span>
              <span>{site.releases} saved releases</span>
              {site.state === "unknown" ? <span>Runtime unverified; rollback unavailable</span> :
                site.canRollback ? <span>Rollback available in Versions</span> : null}
            </InventoryRow>)}</InventoryList>)}
      </InventoryCard>
      <InventoryCard headingId="node-deployments-heading" title="Node.js applications"
        statusLabel="Node deployment status" status={statusText(nodeInventory, "Node Hosting is not enabled on this panel.")}
        loading={nodeInventory.status === "loading"} manageTo="/projects" manageLabel="Manage Node projects">
        {nodeInventory.status === "unavailable" && <p role="alert" className="text-destructive text-sm">{nodeInventory.error}</p>}
        {displayStatus(nodeInventory) === "loading" && <HostingLoading rows={nodeInventory.items.length} />}
        {displayStatus(nodeInventory) === "enabled" && (nodeInventory.items.length === 0
          ? <p className="text-muted-foreground text-sm">No Node projects yet.</p>
          : <InventoryList>{nodeInventory.items.map(node => <InventoryRow key={node.id} name={node.name}
              to={nodeDetailPath(node.id, "deployments")} state={node.state} logsTo={nodeDetailPath(node.id, "logs")}
              details={<RecentDeployments name={node.name} history={[...node.history].reverse()} />}>
              <span title={node.activeRelease ?? undefined}>{releaseLabel(node.activeRelease)}</span>
              {node.state !== node.desired && <span>Desired: {node.desired}</span>}
              {node.state === "unknown" ? <span>Runtime unverified; rollback unavailable</span> :
                node.previousGoodRelease ? <span>Previous good release available for review</span> : null}
            </InventoryRow>)}</InventoryList>)}
      </InventoryCard>
    </div>
  </StandardPageLayout>
}
