import { useNavigate } from "react-router-dom"
import { ProjectBack } from "@/components/project-workspace"
import { SiteCreationForm } from "./site-creation-form"
import type { useOwnedSiteCreation } from "./use-owned-site-creation"
import type { useOwnedSiteInventory } from "./use-owned-site-inventory"

export function SiteCreationWorkspace({ inventory, creation, fromChooser }: {
  fromChooser?: boolean
  inventory: ReturnType<typeof useOwnedSiteInventory>
  creation: ReturnType<typeof useOwnedSiteCreation>
}) {
  const { sites, loading, error, refresh } = inventory
  const navigate = useNavigate()
  const returnToChooser = fromChooser && !error && !creation.unconfirmed

  return <SiteCreationForm creation={creation} sitesCount={sites.length} loading={loading} error={error}
    back={<ProjectBack label={creation.unconfirmed ? "Check websites" : returnToChooser ? "Back to Add project" : "Websites"} disabled={creation.creating}
      onBack={() => {
        if (returnToChooser) return navigate(-1)
        if (creation.unconfirmed && error && !loading) void refresh()
        void navigate("/sites")
      }} />}
    feedback={error || creation.unconfirmed ? <p role="alert" className="text-destructive text-sm">
      {error ?? "This website may already exist. Check websites before trying again."}
    </p> : null} />
}
