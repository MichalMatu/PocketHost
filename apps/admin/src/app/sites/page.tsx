import { cameFromHostingChooser } from "@/app/hosting/hosting-create-entry"
import { useHostingRouteFocus } from "@/app/hosting/use-hosting-route-focus"
import { useHostingToast } from "../use-hosting-toast"
import * as React from "react"
import { matchPath, useLocation, useNavigate, useSearchParams } from "react-router-dom"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { ProjectBack, WorkspaceCard } from "@/components/project-workspace"
import { OperationRecovery } from "@/app/hosting/operation-recovery"
import { ProjectMissingRecovery } from "@/app/hosting/project-missing-recovery"
import { HostingLoading } from "@/components/hosting-loading"
import { siteDetailPath, siteTabQuery, siteWorkspaceTab } from "./site-route"
import { useOwnedSiteCreation } from "./use-owned-site-creation"
import { useOwnedSiteInventory } from "./use-owned-site-inventory"
import { SiteCreationWorkspace } from "./site-creation-workspace"
import { SiteDetailPanel } from "./site-detail-panel"
import { SiteCatalog } from "./site-catalog"

export default function SitesPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const adding = matchPath("/sites/new", location.pathname) !== null
  const selectedSiteId = adding ? null :
    matchPath("/sites/:id", location.pathname)?.params.id ?? searchParams.get("site")
  const inventory = useOwnedSiteInventory()
  const [refreshVersion, setRefreshVersion] = React.useState(0)
  const [backupBusy, setBackupBusy] = React.useState(false)
  const { sites, loading, error, reload, refresh, setSites, setError } = inventory
  const selected = sites.find(site => site.id === selectedSiteId)
  const headingRef = useHostingRouteFocus(adding ? "create" : selectedSiteId ?? "catalog")
  const selection = React.useRef(selectedSiteId)
  React.useEffect(() => {
    selection.current = selectedSiteId
    return () => { selection.current = null }
  }, [selectedSiteId])
  const routeKey = React.useRef<string | null>(location.key)
  React.useEffect(() => {
    routeKey.current = location.key
    return () => { routeKey.current = null }
  }, [location.key])
  const creation = useOwnedSiteCreation({
    sitesCount: sites.length, loading, error, setSites, setError,
    onCreated: (id, message, warning, configure) => {
      if (adding && routeKey.current === location.key) void navigate(siteDetailPath(id) + (configure ? "?setup=1" : ""), {
        replace: true, state: { siteId: id, notice: message, warning },
      })
    },
  })
  const notice = location.state?.siteId === selectedSiteId && typeof location.state?.notice === "string"
    ? location.state.notice : adding ? creation.notice : null
  const notify = useHostingToast("success")
  const startupWarning = location.state?.siteId === selectedSiteId && location.state?.warning === true
  React.useEffect(() => { notify(notice, startupWarning ? "warning" : "success") }, [notice, notify, startupWarning])

  if (!adding && selectedSiteId === null) return (
    <StandardPageLayout title="Static websites" onRefresh={() => void refresh()}
      refreshDisabled={loading || creation.creating} refreshPending={loading}>
      <SiteCatalog sites={sites} loading={loading} error={error} headingRef={headingRef}
        creating={creation.creating} onAdd={() => {
          creation.resetAfterCatalog()
          void navigate("/sites/new")
        }} />
    </StandardPageLayout>
  )

  const checkInventory = () => {
    if (!loading && !creation.creating && !backupBusy) void refresh().then(() => setRefreshVersion(v => v + 1))
  }
  const feedback = <>
    {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
    {creation.creating && <p role="status" className="sr-only">Creating site and verifying readback…</p>}
  </>
  return (
    <StandardPageLayout title={adding ? "Add website" : "Website details"}
      onRefresh={checkInventory} refreshDisabled={loading || creation.creating || backupBusy} refreshPending={loading}>
      {adding ? <SiteCreationWorkspace inventory={inventory} creation={creation}
        fromChooser={cameFromHostingChooser(location.state)} />
        : !creation.creating && selected
          ? <SiteDetailPanel key={selected.id} site={selected} tab={siteWorkspaceTab(searchParams.get("tab"))} headingRef={headingRef}
              setup={searchParams.get("setup") === "1" && Boolean(selected.activeRelease)}
              onCompleteSetup={() => void navigate(siteDetailPath(selected.id), { replace: true })}
              feedback={feedback} refreshVersion={refreshVersion} inventoryLoading={loading} onBackupBusy={setBackupBusy} onCheck={checkInventory}
              onTab={tab => setSearchParams(current => { const next = new URLSearchParams(current); next.set("tab", siteTabQuery(tab)); return next }, { replace: true })}
              onChange={removedId => reload(undefined, removedId)}
              onRemoved={name => {
                if (selection.current === selected.id) void navigate("/sites", {
                  replace: true, state: { siteId: null, notice: "Archived " + name + "." },
                })
              }} />
          : <WorkspaceCard title={<span ref={!loading && !creation.creating ? headingRef : undefined}>Website details</span>} action={<ProjectBack label="Show all sites" onBack={() => void navigate("/sites")} />}>
              {feedback}
              {loading && <HostingLoading panel />}
              {!loading && error && <OperationRecovery checkLabel="Check website" onCheck={checkInventory} />}
              {!loading && !error && !creation.creating && <ProjectMissingRecovery projectId={selectedSiteId} />}
            </WorkspaceCard>}
    </StandardPageLayout>
  )
}
