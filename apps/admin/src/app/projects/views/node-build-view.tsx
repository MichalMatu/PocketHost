import { useNodeBuildObservation } from "../state/use-node-build-observation"
import { WorkspaceCard } from "@/components/project-workspace"
import { RefreshStatus } from "@/components/refresh-status"
import { formatBytes } from "@/lib/format-memory"
import { NodeBuildObservation, NodeDependencyObservation, NodeDependencyInventory } from "../node-runtime-details"
import { NodeFeedback } from "./node-feedback"
import { scopedNodeController } from "./node-feedback-scope"
import { Button } from "@/components/ui/button"
import { NodeRequirementsView } from "./node-requirements-view"
import { reviewDependencies, installDependencies, reviewBuild, executeBuild, checkBuildSyntax, prepareDependencies, prepareBuild } from "../actions/node-build-actions"
import type { SelectedNodeController } from "../state/use-node-project-controller"

export function NodeBuildView({ controller, standalone = false, refreshVersion = 0 }: { controller: SelectedNodeController; standalone?: boolean; refreshVersion?: number }) {
  const { busy, ownerAuthorized, editorDirty, selected, dependencyApproved, setDependencyApproved, dependencyInstallEnabled, dependencyReview, buildApproved, setBuildApproved, buildEnabled, buildReview, plan, buildCheck } = controller
  const direct = standalone && controller.accessMode === "trusted-lan"
  const observed = useNodeBuildObservation(controller, direct, refreshVersion)
  const depsController = standalone ? scopedNodeController(controller, "dependencies") : controller
  const buildController = standalone ? scopedNodeController(controller, "build") : controller
  const d = observed.dependency
  const b = observed.build
  const displayedDependency = observed.displayDependency
  const displayedBuild = observed.displayBuild
  const directDisabled = busy || !ownerAuthorized || editorDirty || !selected.candidateRelease
  const dependencies = <div className={direct ? "flex flex-wrap gap-2" : "grid justify-items-start gap-3"}>
      <NodeRequirementsView key={selected.id} controller={depsController} dialog={standalone} />
      {direct ? <Button variant="outline" disabled={directDisabled || !observed.dependencyEnabled || d?.status !== "review-required" || !d.installRequired || d.blockers.length > 0}
        onClick={() => depsController.action(() => prepareDependencies(depsController))}>Install dependencies</Button> : <>
      <Button variant="outline" disabled={busy || !ownerAuthorized || editorDirty || !selected.candidateRelease}
        onClick={() => depsController.action(async () => {
          await reviewDependencies(depsController)
        })}>Review dependency setup</Button>
      <label className="flex min-h-11 cursor-pointer items-start gap-2 text-sm">
        <input type="checkbox" className="size-4 shrink-0" aria-label="Approve Node dependency install"
          checked={dependencyApproved} onChange={event => setDependencyApproved(event.target.checked)}
          disabled={busy || !dependencyInstallEnabled || dependencyReview?.status !== "review-required"} />
        I authorize one isolated npm ci for this PocketHost release (network downloads permitted).
      </label>
      <Button variant="outline" disabled={busy || !ownerAuthorized || editorDirty || !dependencyApproved ||
        !dependencyInstallEnabled || !selected.candidateRelease ||
        dependencyReview?.release !== selected.candidateRelease ||
        dependencyReview.status !== "review-required" || !dependencyReview.installRequired ||
        dependencyReview.blockers.length > 0}
        onClick={() => depsController.action(async () => {
          await installDependencies(depsController)
        })}>Install approved dependencies</Button></>}
  </div>
  const build = <div className={direct ? "flex flex-wrap items-start gap-2" : "grid justify-items-start gap-3"}>
      {direct ? <Button variant="outline" disabled={directDisabled || !observed.buildEnabled || b?.status !== "ready-to-build" || !b.buildRequired || !b.dependenciesPrepared || b.blockers.length > 0}
        onClick={() => buildController.action(() => prepareBuild(buildController))}>Build</Button> : <>
      <Button variant="outline" disabled={busy || !ownerAuthorized || editorDirty || !selected.candidateRelease}
        onClick={() => buildController.action(async () => {
          await reviewBuild(buildController)
        })}>Review Node build</Button>
      <label className="flex min-h-11 cursor-pointer items-start gap-2 text-sm">
        <input type="checkbox" className="size-4 shrink-0" aria-label="Approve Node build execution"
          checked={buildApproved} onChange={value => setBuildApproved(value.target.checked)}
          disabled={busy || !buildEnabled || buildReview?.status !== "ready-to-build"} />
        I explicitly approve running the displayed build script from this trusted project.
        It runs as the Termux user; the private folder is not an OS sandbox.
      </label>
      <Button variant="outline" disabled={busy || !ownerAuthorized || editorDirty || !buildApproved ||
        !buildEnabled || !selected.candidateRelease ||
        buildReview?.release !== selected.candidateRelease ||
        buildReview.status !== "ready-to-build" ||
        !buildReview.dependenciesPrepared || !buildReview.buildRequired ||
        buildReview.blockers.length > 0}
        onClick={() => buildController.action(async () => {
          await executeBuild(buildController)
        })}>Execute approved Node build</Button></>}
      <Button disabled={busy || !ownerAuthorized || editorDirty || !plan?.allowed || !selected.candidateRelease}
        variant="outline" onClick={() => buildController.action(async () => {
          await checkBuildSyntax(buildController)
        })}>Check Node build syntax</Button>
    {!direct && <p className="text-muted-foreground text-xs min-h-8 sm:min-h-4" role="status">
      {buildCheck && <>Candidate syntax: {buildCheck.status} · No project code executed.</>}
    </p>}
  </div>
  if (standalone) return <>
    <WorkspaceCard title="Dependencies">
      {dependencies}
      {direct ? <>
        <div aria-label="Dependency verification" data-review-state={d ? "checked" : "unverified"}>
          <RefreshStatus pageRead pending={observed.dependencyPending}>
            <span aria-label="Node dependency setup">
              {observed.dependencyPending && displayedDependency && <span className="sr-only">Previous result while refreshing. </span>}
              {displayedDependency ? dependencySummary(displayedDependency.status, observed.displayDependencyEnabled) : observed.dependencyStatus}
            </span>
          </RefreshStatus>
          {displayedDependency && (displayedDependency.status === "blocked" || displayedDependency.status === "review-required") && displayedDependency.blockers.length > 0 &&
            <p className="text-sm break-words text-muted-foreground">{displayedDependency.blockers.join(", ")}</p>}
        </div>
        <NodeDependencyInventory stable pending={observed.dependencyPending} dependencyReview={observed.displayDependency} />
      </> : <>
        <NodeDependencyObservation dependencyReview={dependencyReview} />
        <NodeDependencyInventory dependencyReview={dependencyReview?.release === selected.candidateRelease && !editorDirty ? dependencyReview : null} />
      </>}
      <NodeFeedback controller={controller} showDiagnostics={false} scope="dependencies" />
    </WorkspaceCard>
    <WorkspaceCard title="Build">
      {build}
      {direct ? <div aria-label="Build verification" data-review-state={b ? "checked" : "unverified"}>
        <RefreshStatus pageRead pending={observed.buildPending}>
          <span aria-label="Node build setup">
            {observed.buildPending && displayedBuild && <span className="sr-only">Previous result while refreshing. </span>}
            {displayedBuild ? buildSummary(displayedBuild.status, observed.displayBuildEnabled) : observed.buildStatus}
          </span>
        </RefreshStatus>
        {displayedBuild?.status === "verified" && displayedBuild.artifact && <p className="text-sm text-muted-foreground">{displayedBuild.artifact.entries} files · {formatBytes(displayedBuild.artifact.bytes)}</p>}
        {displayedBuild && displayedBuild.buildRequired && displayedBuild.status !== "verified" && displayedBuild.status !== "not-required" && displayedBuild.blockers.length > 0 &&
          <p className="text-sm break-words text-muted-foreground">{displayedBuild.blockers.join(", ")}</p>}
        {buildCheck?.release === selected.candidateRelease && !editorDirty && <p className="text-xs text-muted-foreground" role="status">Candidate syntax: {buildCheck.status} · No project code executed.</p>}
      </div> : <NodeBuildObservation buildReview={buildReview} />}
      <NodeFeedback controller={controller} showDiagnostics={false} scope="build" />
    </WorkspaceCard>
  </>
  return <section data-testid="node-advanced-setup" className="rounded-lg border p-3">
    <h3 className="text-sm font-medium">Dependencies &amp; build
      <span className="ml-2 text-xs font-normal text-muted-foreground">Advanced · separate approval</span>
    </h3>
    <div className="mt-3 space-y-4">{dependencies}
      <NodeDependencyInventory dependencyReview={dependencyReview?.release === selected.candidateRelease && !editorDirty ? dependencyReview : null} />{build}</div>
  </section>
}

function dependencySummary(status: "not-required" | "review-required" | "prepared" | "blocked", enabled: boolean) {
  switch (status) {
    case "not-required": return "No dependency installation required."
    case "prepared": return "Installed dependencies verified."
    case "blocked": return "Dependency installation blocked."
    case "review-required": return enabled ? "Dependency installation required." : "Dependency installation unavailable."
  }
}

function buildSummary(status: "not-required" | "requires-dependencies" | "ready-to-build" | "verified" | "blocked", enabled: boolean) {
  switch (status) {
    case "not-required": return "No build required."
    case "requires-dependencies": return "Prepare dependencies before building."
    case "verified": return "Build artifact verified."
    case "blocked": return "Build blocked."
    case "ready-to-build": return enabled ? "Ready to build." : "Build execution unavailable."
  }
}
