import { Plus } from "lucide-react"

import { HostingProjectRow } from "@/components/hosting-project-row"
import { HostingLoading } from "@/components/hosting-loading"
import { InventoryList } from "@/components/inventory-card"
import { pageActionClass } from "@/components/layouts/standard-page-layout"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { FleetSite } from "@/lib/site-fleet-schema"
import { siteDetailPath } from "./site-route"

export function SiteCatalog({ sites, loading, error, creating, onAdd }: {
  sites: FleetSite[]
  loading: boolean
  error: string | null
  creating: boolean
  onAdd: () => void
}) {
  return (
    <Card role="region" aria-labelledby="static-sites-heading">
      <CardHeader>
        <CardTitle><h2 id="static-sites-heading">Static websites</h2></CardTitle>
        <CardAction>
          <Button className={pageActionClass} disabled={creating || loading || error !== null || sites.length >= 8}
            onClick={onAdd}><Plus aria-hidden="true" data-icon="inline-start" />Add website</Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading && sites.length === 0 && <HostingLoading label="Reading owned site inventory…" />}
        {loading && sites.length > 0 && <span role="status" className="sr-only">Refreshing owned site inventory…</span>}
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {creating && <p role="status">Creating site and verifying readback…</p>}
        {(!loading || sites.length > 0) && !error && !creating && (sites.length === 0
          ? <p className="text-muted-foreground">No static sites yet.</p>
          : <InventoryList>
            {sites.map(site => (
              <li key={site.id}>
                <HostingProjectRow name={site.name} to={siteDetailPath(site.id)}
                  status={site.state === "running" ? "Running" : site.state === "stopped" ? "Stopped" : "Unknown"}
                  statusVariant={site.state === "unknown" ? "destructive" : site.state === "running" ? "secondary" : "outline"}
                  metadata={<span>Port {site.port}</span>} />
              </li>
            ))}
          </InventoryList>)}
      </CardContent>
    </Card>
  )
}
