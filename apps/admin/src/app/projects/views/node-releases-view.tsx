import { deleteRelease, useReleasePrune } from "../../hosting/release-prune"
import { restoreCandidateSource } from "../actions/node-source-actions"
import { NodeReleaseInventory } from "../node-release-inventory"
import type { SelectedNodeController } from "../state/use-node-project-controller"

export function NodeReleasesView({ controller, standalone = false }: { controller: SelectedNodeController; standalone?: boolean }) {
  const { releases, releasesLoading, releasesError, releasesChecked, busy, runtime, action, loadReleases, selected } = controller
  const canSelect = controller.ownerAuthorized && !controller.catalogReading && !controller.initialInspectionPending &&
    !controller.runtimeLoading && runtime?.state !== "unknown" && Boolean(selected.candidateRelease) &&
    releases.some(release => release.id === selected.candidateRelease && release.candidate)
  const canPrune = Boolean(standalone && canSelect && !busy && releasesChecked && !releasesLoading && !releasesError &&
    runtime && runtime.desired === "stopped" && ["stopped", "not-provisioned"].includes(runtime.state))
  const protectedReleases = [selected.candidateRelease, selected.previousCandidate, runtime?.activeRelease,
    runtime?.lastGoodRelease, runtime?.previousGoodRelease]
  const scope = JSON.stringify([selected.id, controller.token, selected.deploymentCount, protectedReleases, runtime?.state, releases.map(row => row.id)])
  const prune = useReleasePrune(selected.id, controller.token, scope, canPrune, (release, revision) => action(async () => {
    if (!canPrune || protectedReleases.includes(release)) return
    try {
      await deleteRelease(selected.id, release, controller.token, revision)
      await loadReleases(selected.id, releases.map(row => row.id).filter(id => id !== release))
      controller.setMessage("Archived release deleted.")
    } catch {
      controller.beginInspection()
      throw new Error("Release removal unconfirmed. Refresh project before retrying.")
    }
  }))
  return <>
    <NodeReleaseInventory standalone={standalone} releases={releases} loading={releasesLoading}
      error={releasesError} checked={releasesChecked} busy={busy}
      activeRelease={runtime?.activeRelease} running={runtime?.state === "running"}
      onRefresh={() => action(() => loadReleases(selected.id))}
      onSelect={standalone && canSelect && !prune.reading ? release => action(() => restoreCandidateSource(controller, release)) : undefined}
      onPrune={canPrune && !prune.reading ? release => void prune.review(release) : undefined}
      protectedReleases={protectedReleases} />
    {prune.error && <p role="alert" className="text-sm text-destructive">{prune.error}</p>}
    {prune.dialog}
  </>
}
