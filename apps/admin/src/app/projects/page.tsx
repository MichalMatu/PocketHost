import { useState } from "react"
import { readGitHubNodeSelection } from "@/app/hosting/github-node-selection"
import { matchPath, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom"
import { Plus } from "lucide-react"
import { HostingLoading } from "@/components/hosting-loading"
import { ProjectBack, WorkspaceCard } from "@/components/project-workspace"
import { StandardPageLayout, pageActionClass } from "@/components/layouts/standard-page-layout"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { useNodeProjectController } from "./state/use-node-project-controller"
import { NodeAccessView } from "./views/node-access-view"
import { NodeFeedback } from "./views/node-feedback"
import { NodeCatalogView } from "./views/node-catalog-view"
import { NodeCreateView } from "./views/node-create-view"
import { NodeHostDiagnosticsView } from "./views/node-host-diagnostics-view"
import { refreshNodeWorkspace, type NodeRefreshSample } from "./views/node-refresh-state"
import { NodeWorkspace } from "./views/node-workspace"
import { nodeWorkspaceTab } from "./views/node-workspace-route"

import { PythonProjectsPage } from "./python/python-projects-page"

export default function ProjectsPage() {
  const location = useLocation()
  const [params] = useSearchParams()
  if (params.get("runtime") === "python" &&
      (location.pathname === "/projects" || location.pathname === "/projects/new"))
    return <PythonProjectsPage adding={location.pathname === "/projects/new"} />
  return <NodeProjectsPage />
}

function NodeProjectsPage() {
  const location = useLocation()
  const githubSelection = readGitHubNodeSelection(location.state)
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const adding = matchPath("/projects/new", location.pathname) !== null
  const backups = matchPath("/projects/backups", location.pathname) !== null
  const diagnostics = matchPath("/projects/diagnostics", location.pathname) !== null
  const requested = adding || backups || diagnostics ? null :
    matchPath("/projects/:id", location.pathname)?.params.id ?? params.get("project")
  const c = useNodeProjectController(requested)
  const [refreshVersion, setRefreshVersion] = useState(0)
  const [refreshSample, setRefreshSample] = useState<NodeRefreshSample | null>(null)
  const selected = c.selected?.id === requested ? c.selected : undefined
  const detail = requested !== null
  const go = (url: string) => { void navigate(url) }
  if (backups) return <Navigate to="/project-backups" replace />
  const title = adding ? "Add Node.js application" : diagnostics ? "Node hosting diagnostics" : "Node.js applications"
  if (adding || !detail) return (
    <StandardPageLayout title={title} onRefresh={() => refreshNodeWorkspace(c, undefined, () => setRefreshVersion(v => v + 1))} refreshDisabled={c.busy} refreshPending={c.catalogReading || c.releasesLoading || c.runtimeLoading}>
      <NodeAccessView controller={c} showTrusted={false} />
      {adding ? <NodeCreateView controller={c} standalone onCreated={id => githubSelection
        ? void navigate("/projects/" + id + "?tab=source", { state: githubSelection, replace: true }) : go("/projects/" + id)}
        onBack={() => go("/projects")} feedback={<>{githubSelection && <p className="text-sm break-all">Selected GitHub project: {githubSelection.repository} · {githubSelection.directory || "/"} · {githubSelection.commit.slice(0, 12)}</p>}<NodeFeedback controller={c} showDiagnostics={false} /></>} />
        : diagnostics ? <WorkspaceCard title="Node hosting diagnostics" action={<ProjectBack label="Applications" disabled={c.busy} onBack={() => go("/projects")} />}>
          <NodeFeedback controller={c} showDiagnostics={false} />
          {c.catalogState === "loading" && <HostingLoading panel />}
          <NodeHostDiagnosticsView controller={c} refreshVersion={refreshVersion} />
        </WorkspaceCard>
        : <Card role="region" aria-labelledby="node-catalog-heading">
          <CardHeader>
            <CardTitle><h2 id="node-catalog-heading">Node.js applications</h2></CardTitle>
            <CardAction>
              <Button className={pageActionClass} disabled={c.busy || c.catalogState === "disabled"} onClick={() => go("/projects/new")}>
                <Plus aria-hidden="true" data-icon="inline-start" />Add application
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-4">
            <NodeFeedback controller={c} showDiagnostics={false} />
            <NodeCatalogView controller={c} embedded onSelect={id => go("/projects/" + id)} />
          </CardContent>
        </Card>}
    </StandardPageLayout>
  )
  const back = <ProjectBack label="Applications" disabled={c.busy} onBack={() => go("/projects")} />
  const feedback = <>
    <NodeAccessView controller={c} showTrusted={false} />
    <NodeFeedback controller={c} showDiagnostics={false} scope={detail && selected ? "project" : undefined} />
  </>
  return <StandardPageLayout title={detail ? "Application details" : title}
    onRefresh={() => refreshNodeWorkspace(c, selected?.id, () => setRefreshVersion(v => v + 1), setRefreshSample)} refreshDisabled={c.busy || c.initialInspectionPending} refreshPending={c.catalogReading || c.releasesLoading || c.runtimeLoading || (detail && c.initialInspectionPending)}>
    {detail && c.catalogState === "ready" && selected && (!c.initialInspectionPending || nodeWorkspaceTab(params.get("tab")) === "overview")
      ? <NodeWorkspace key={selected.id} controller={{ ...c, selected, busy: c.busy || c.initialInspectionPending,
          canPublish: c.canPublish && !c.initialInspectionPending }} tab={nodeWorkspaceTab(params.get("tab"))}
          githubSelection={githubSelection}
          feedback={feedback} refreshVersion={refreshVersion}
          refreshSample={c.busy ? refreshSample : null}
          onTab={tab => setParams(current => { const next = new URLSearchParams(current); next.set("tab", tab); return next }, { replace: true })}
          onRemoved={() => go("/projects")} />
      : <WorkspaceCard title={detail ? "Application details" : title} action={back}>
          {feedback}
          {c.catalogState === "ready" && !c.projects.some(project => project.id === requested)
              ? <p role="alert">Application not found.</p>
              : c.catalogState === "loading" || c.catalogState === "ready" ? <HostingLoading label="Loading application…" panel /> : null}
        </WorkspaceCard>}
  </StandardPageLayout>
}
