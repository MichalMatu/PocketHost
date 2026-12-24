import { cameFromHostingChooser } from "@/app/hosting/hosting-create-entry"
import { useHostingRouteFocus } from "@/app/hosting/use-hosting-route-focus"
import { useState } from "react"
import { GITHUB_IMPORT_ROUTE, githubImportSetupState, readGitHubImportSetupState, readGitHubNodeSelection } from "@/app/hosting/github-node-selection"
import { matchPath, Navigate, useLocation, useNavigate, useNavigationType, useSearchParams } from "react-router-dom"
import { Plus } from "lucide-react"
import { HostingLoading } from "@/components/hosting-loading"
import { ProjectBack, WorkspaceCard } from "@/components/project-workspace"
import { OperationRecovery } from "@/app/hosting/operation-recovery"
import { ProjectMissingRecovery } from "@/app/hosting/project-missing-recovery"
import { StandardPageLayout, pageActionClass } from "@/components/layouts/standard-page-layout"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { useNodeProjectController } from "./state/use-node-project-controller"
import { NodeAccessView } from "./views/node-access-view"
import { NodeFeedback } from "./views/node-feedback"
import { NodeCatalogView } from "./views/node-catalog-view"
import { NodeCreateView } from "./views/node-create-view"
import { NodeInitialSetupView } from "./views/node-initial-setup-view"
import { NodeHostDiagnosticsView } from "./views/node-host-diagnostics-view"
import { refreshNodeWorkspace, type NodeRefreshSample } from "./views/node-refresh-state"
import { NodeWorkspace } from "./views/node-workspace"
import { nodeWorkspaceTab } from "./views/node-workspace-route"

export function NodeProjectsPage() {
  const location = useLocation()
  const githubImport = readGitHubImportSetupState(location.state)
  const githubSelection = readGitHubNodeSelection(githubImport ?? location.state)
  const navigate = useNavigate()
  const navigationType = useNavigationType()
  const [params, setParams] = useSearchParams()
  const newRoute = matchPath("/projects/new", location.pathname) !== null
  const draft = params.get("draft")
  const setup = newRoute && draft !== null && /^node-[a-f0-9]{32}$/.test(draft)
  const adding = newRoute && !setup
  const backups = matchPath("/projects/backups", location.pathname) !== null
  const diagnostics = matchPath("/projects/diagnostics", location.pathname) !== null
  const requested = setup ? draft : adding || backups || diagnostics ? null :
    matchPath("/projects/:id", location.pathname)?.params.id ?? params.get("project")
  const c = useNodeProjectController(requested)
  const [refreshVersion, setRefreshVersion] = useState(0)
  const [refreshSample, setRefreshSample] = useState<NodeRefreshSample | null>(null)
  const selected = c.selected?.id === requested ? c.selected : undefined
  const detail = requested !== null
  const byNavigation = detail && navigationType === "PUSH"
  const headingRef = useHostingRouteFocus(adding ? "create" : diagnostics ? "diagnostics" : requested ?? "catalog", byNavigation)
  const returnToSource = githubImport && githubSelection && c.createPhase !== "unknown"
  const returnToChooser = c.createPhase !== "unknown" && cameFromHostingChooser(location.state)
  const go = (url: string) => { void navigate(url) }
  const goFromCreate = () => {
    if (c.createPhase === "unknown") {
      refreshNodeWorkspace(c)
      go("/projects")
    } else if (returnToSource) {
      void navigate(GITHUB_IMPORT_ROUTE, { replace: true, state: githubImportSetupState(githubImport) })
    } else if (returnToChooser) {
      void navigate(-1)
    } else {
      go("/projects")
    }
  }
  if (backups) return <Navigate to="/project-backups" replace />
  const title = adding || setup ? "Add Node.js application" : diagnostics ? "Node hosting diagnostics" : "Node.js applications"
  if (adding || !detail) return (
    <StandardPageLayout title={title} onRefresh={() => refreshNodeWorkspace(c, undefined, () => setRefreshVersion(v => v + 1), undefined, adding)} refreshDisabled={c.busy} refreshPending={c.catalogReading || c.releasesLoading || c.runtimeLoading}>
      <NodeAccessView controller={c} showTrusted={false} />
      {adding ? <NodeCreateView controller={c} standalone guided={Boolean(githubSelection)}
        suggestedName={githubSelection?.repository.split("/").at(-1)?.replace(/[-_]+/g, " ").replace(/\b[a-z]/g, letter => letter.toUpperCase()).slice(0, 60)}
        onCreated={id => navigate(githubSelection ? "/projects/new?draft=" + id : "/projects/" + id + "?tab=source",
          { state: githubSelection, replace: true })}
        backLabel={c.createPhase === "unknown" ? "Check applications" : returnToSource ? "Back to repository" : returnToChooser ? "Back to Add project" : undefined}
        onBack={goFromCreate} feedback={<>{githubSelection && <p className="text-sm break-all">Selected GitHub project: {githubSelection.repository} · {githubSelection.directory || "/"} · {githubSelection.commit.slice(0, 12)}</p>}{c.createPhase !== "unknown" && <NodeFeedback controller={c} showDiagnostics={false} />}</>} />
        : diagnostics ? <WorkspaceCard title="Node hosting diagnostics" action={<ProjectBack label="Applications" disabled={c.busy} onBack={() => go("/projects")} />}>
          <NodeFeedback controller={c} showDiagnostics={false} />
          {c.catalogState === "loading" && <HostingLoading panel />}
          <NodeHostDiagnosticsView controller={c} refreshVersion={refreshVersion} />
        </WorkspaceCard>
        : <Card role="region" aria-labelledby="node-catalog-heading">
          <CardHeader>
            <CardTitle><h2 id="node-catalog-heading" ref={headingRef}>Node.js applications</h2></CardTitle>
            <CardAction>
              <Button className={pageActionClass} disabled={c.busy || c.catalogState === "disabled"} onClick={() => go("/projects/new")}>
                <Plus aria-hidden="true" data-icon="inline-start" />Add application
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-4">
            <NodeFeedback controller={c} showDiagnostics={false} />
            <NodeCatalogView controller={c} embedded projectPath={id => "/projects/" + id} />
          </CardContent>
        </Card>}
    </StandardPageLayout>
  )
  const back = <ProjectBack label="Applications" disabled={c.busy} onBack={() => go("/projects")} />
  const feedback = <>
    <NodeAccessView controller={c} showTrusted={false} />
    <NodeFeedback controller={c} showDiagnostics={false} scope={detail && selected ? "project" : undefined} />
  </>
  const checkApplication = () => {
    if (!c.busy && !c.initialInspectionPending)
      refreshNodeWorkspace(c, selected?.id, () => setRefreshVersion(v => v + 1), setRefreshSample)
  }
  // Legacy initial GitHub drafts can resume in the dedicated flow; never divert an active application.
  if (!setup && selected && githubSelection && params.get("tab") === "source" &&
      c.initialInspectionSettled && !c.busy && c.runtime && !c.runtime.activeRelease &&
      c.runtime.state !== "unknown") {
    return <Navigate to={"/projects/new?draft=" + selected.id} state={githubSelection} replace />
  }
  if (setup) return <StandardPageLayout title="Add Node.js application"
    onRefresh={checkApplication} refreshDisabled={c.busy || c.initialInspectionPending}
    refreshPending={c.catalogReading || c.runtimeLoading || c.initialInspectionPending}>
    <NodeAccessView controller={c} showTrusted={false} />
    {selected && c.catalogState === "ready" && !c.initialInspectionPending
      ? <NodeInitialSetupView key={selected.id} controller={{ ...c, selected }}
          selection={githubSelection} onCheck={checkApplication}
          refreshVersion={refreshVersion} onExit={() => go("/projects")}
          onOpen={() => go("/projects/" + selected.id)} />
      : <WorkspaceCard title="Prepare application" action={back}>
          <NodeFeedback controller={c} showDiagnostics={false} />
          {c.catalogState === "ready" && !c.projects.some(project => project.id === requested)
            ? <ProjectMissingRecovery projectId={requested} />
            : <HostingLoading label="Loading draft…" panel />}
        </WorkspaceCard>}
  </StandardPageLayout>
  return <StandardPageLayout title={detail ? "Application details" : title}
    onRefresh={checkApplication} refreshDisabled={c.busy || c.initialInspectionPending} refreshPending={c.catalogReading || c.releasesLoading || c.runtimeLoading || (detail && c.initialInspectionPending)}>
    {detail && c.catalogState === "ready" && selected && (!c.initialInspectionPending || nodeWorkspaceTab(params.get("tab")) === "overview")
      ? <NodeWorkspace key={selected.id} controller={{ ...c, selected, busy: c.busy || c.initialInspectionPending,
          canPublish: c.canPublish && !c.initialInspectionPending }} tab={nodeWorkspaceTab(params.get("tab"))}
          githubSelection={githubSelection} headingRef={c.initialInspectionSettled ? headingRef : undefined}
          feedback={feedback} refreshVersion={refreshVersion} onCheck={checkApplication}
          refreshSample={c.busy ? refreshSample : null}
          onTab={tab => setParams(current => { const next = new URLSearchParams(current); next.set("tab", tab); return next }, { replace: true })}
          onRemoved={() => go("/projects")} />
      : <WorkspaceCard title={<span ref={c.catalogState === "ready" && !c.projects.some(project => project.id === requested) ? headingRef : undefined}>
          {detail ? "Application details" : title}
        </span>} action={back}>
          {feedback}
          {c.catalogState === "error" && !c.busy && !c.catalogReading && <OperationRecovery onCheck={checkApplication} />}
          {c.catalogState === "ready" && !c.projects.some(project => project.id === requested)
              ? <ProjectMissingRecovery projectId={requested} />
              : c.catalogState === "loading" || c.catalogState === "ready" ? <HostingLoading label="Loading application…" panel /> : null}
        </WorkspaceCard>}
  </StandardPageLayout>
}
