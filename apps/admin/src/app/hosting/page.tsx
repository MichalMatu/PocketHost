import { siteDetailPath } from "@/app/sites/site-route"
import { nodeDetailPath } from "@/app/projects/node-route"
import { Link } from "react-router-dom"

import { StandardPageLayout, pageActionClass } from "@/components/layouts/standard-page-layout"
import { HostingLoading } from "@/components/hosting-loading"
import { InventoryCard, InventoryList, InventoryRow } from "@/components/inventory-card"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useHostingInventory, displayStatus, type Inventory } from "@/lib/use-hosting-inventory"

function statusText<T extends { state: string }>(inventory: Inventory<T>): string {
  if (inventory.status === "loading") return inventory.previousStatus ? "Refreshing · previous inventory" : "Checking live inventory…"
  if (inventory.status === "disabled") return "Not enabled on this panel"
  if (inventory.status === "unavailable") return "Status unavailable — retry Refresh"
  const running = inventory.items.filter(item => item.state === "running").length
  const unknown = inventory.items.filter(item => item.state === "unknown").length
  return `${running} running · ${inventory.items.length} total${unknown ? ` · ${unknown} unknown` : ""}`
}

function releaseLabel(release: string | null): string {
  return release ? "Active release" : "None published"
}

export default function HostingPage() {
  const { staticInventory, nodeInventory, refresh } = useHostingInventory()

  return (
    <StandardPageLayout title="Hosting" onRefresh={refresh}>
      <div className="grid gap-4 lg:grid-cols-2">
        <InventoryCard headingId="static-hosting-heading" title="Static Hosting"
          statusLabel="Static hosting status" status={statusText(staticInventory)}
          loading={staticInventory.status === "loading"} manageTo="/sites" manageLabel="Manage static websites">
          {displayStatus(staticInventory) === "loading" && <HostingLoading rows={staticInventory.items.length} />}
          {displayStatus(staticInventory) === "enabled" && (
            staticInventory.items.length === 0
              ? <p className="text-muted-foreground">No static websites yet.</p>
              : <InventoryList>
                {staticInventory.items.map(site => (
                  <InventoryRow key={site.id} name={site.name} to={siteDetailPath(site.id)} state={site.state}
                    logsTo={siteDetailPath(site.id, "Logs")}>
                    <span title={site.activeRelease ?? undefined}>{releaseLabel(site.activeRelease)}</span>
                    <span>{site.releases} releases</span>
                    {site.state === "running" && (
                      <span>HTTP: {site.healthy === true ? "healthy" : site.healthy === false ? "unavailable" : "not checked"}</span>
                    )}
                  </InventoryRow>
                ))}
              </InventoryList>
          )}
        </InventoryCard>
        <InventoryCard headingId="node-hosting-heading" title="Node.js Hosting"
          statusLabel="Node hosting status" status={statusText(nodeInventory)}
          loading={nodeInventory.status === "loading"} manageTo="/projects" manageLabel="Manage Node.js projects">
          {displayStatus(nodeInventory) === "loading" && <HostingLoading rows={nodeInventory.items.length} />}
          {displayStatus(nodeInventory) === "enabled" && (
            nodeInventory.items.length === 0
              ? <p className="text-muted-foreground">No Node.js projects yet.</p>
              : <InventoryList>
                {nodeInventory.items.map(project => (
                  <InventoryRow key={project.id} name={project.name}
                    to={nodeDetailPath(project.id)} state={project.state}
                    logsTo={nodeDetailPath(project.id, "logs")}>
                    <span title={project.activeRelease ?? undefined}>{releaseLabel(project.activeRelease)}</span>
                    {project.port !== null && <span>Port: {project.port}</span>}
                    {project.state !== project.desired && <span>Desired: {project.desired}</span>}
                  </InventoryRow>
                ))}
              </InventoryList>
          )}
        </InventoryCard>
      </div>
      <Card>
        <CardHeader>
          <CardTitle><h2>Hosting operations</h2></CardTitle>
          <CardDescription>Review release history across projects.</CardDescription>
        </CardHeader>
        <CardContent>
          <nav aria-label="Hosting operations" className="flex flex-wrap gap-2">
            <Link to="/deployments" className={buttonVariants({ variant: "outline", className: pageActionClass })}>Deployment history</Link>
            <Link to="/hosting/new" className={buttonVariants({ variant: "outline", className: pageActionClass })}>Add project</Link>
          </nav>
        </CardContent>
      </Card>
    </StandardPageLayout>
  )
}
