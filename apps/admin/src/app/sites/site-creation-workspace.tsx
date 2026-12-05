import { Link } from "react-router-dom"
import { buttonVariants } from "@/components/ui/button"
import { pageActionClass } from "@/components/layouts/standard-page-layout"
import { SiteCreationForm } from "./site-creation-form"
import type { useOwnedSiteCreation } from "./use-owned-site-creation"
import type { useOwnedSiteInventory } from "./use-owned-site-inventory"

export function SiteCreationWorkspace({ inventory, creation }: {
  inventory: ReturnType<typeof useOwnedSiteInventory>
  creation: ReturnType<typeof useOwnedSiteCreation>
}) {
  const { sites, loading, error } = inventory
  const { creating, notice } = creation

  return <SiteCreationForm creation={creation} sitesCount={sites.length} loading={loading} error={error}
    back={<Link to="/sites" className={buttonVariants({ variant: "outline", className: pageActionClass })}>Websites</Link>}
    feedback={error ? <p role="alert" className="text-destructive text-sm">{error}</p> :
      notice && !creating ? <p role="status" className="text-sm">{notice}</p> : null} />
}
