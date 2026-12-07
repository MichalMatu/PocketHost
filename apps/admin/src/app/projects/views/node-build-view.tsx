import { useNodeBuildObservation } from "../state/use-node-build-observation"
import { WorkspaceCard } from "@/components/project-workspace"
import { RefreshStatus } from "@/components/refresh-status"
import { NodeBuildObservation, NodeDependencyObservation, NodeDependencyInventory } from "../node-runtime-details"
import { NodeFeedback, scopedNodeController } from "./node-feedback"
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
  const dependencies = <div className="grid justify-items-start gap-3">
      <NodeRequirementsView key={selected.id} controller={depsController} dialog={standalone} />
      {direct ? <Button variant="outline" disabled={busy || !ownerAuthorized || editorDirty || !selected.candidateRelease}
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
  const build = <div className="grid justify-items-start gap-3">
      {direct ? <Button variant="outline" disabled={busy || !ownerAuthorized || editorDirty || !selected.candidateRelease}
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
    <p className="text-muted-foreground text-xs min-h-8 sm:min-h-4" role="status">
      {buildCheck && <>Candidate syntax: {buildCheck.status} · No project code executed.</>}
    </p>
  </div>
  if (standalone) return <>
    <WorkspaceCard title="Dependencies">
      {dependencies}
      {direct ? <>
        <div className="h-16 overflow-auto" aria-label="Dependency verification">
          <RefreshStatus pageRead pending={observed.dependencyPending}>{observed.dependencyStatus}</RefreshStatus>
          <NodeDependencyObservation dependencyReview={observed.displayDependency} />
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
      {direct ? <div className="h-24 overflow-auto" aria-label="Build verification">
        <RefreshStatus pageRead pending={observed.buildPending}>{observed.buildStatus}</RefreshStatus>
        <NodeBuildObservation buildReview={observed.displayBuild} />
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
