import { restoreCandidateSource } from "../actions/node-source-actions"
import { NodeReleaseInventory } from "../node-release-inventory"
import type { SelectedNodeController } from "../state/use-node-project-controller"

export function NodeReleasesView({ controller, standalone = false }: { controller: SelectedNodeController; standalone?: boolean }) {
  const { releases, releasesLoading, releasesError, releasesChecked, busy, runtime, action, loadReleases, selected } = controller
  const canSelect = controller.ownerAuthorized && !controller.catalogReading && !controller.initialInspectionPending &&
    !controller.runtimeLoading && runtime?.state !== "unknown" && Boolean(selected.candidateRelease) &&
    releases.some(release => release.id === selected.candidateRelease && release.candidate)
  return <>
    <NodeReleaseInventory standalone={standalone} releases={releases} loading={releasesLoading}
      error={releasesError} checked={releasesChecked} busy={busy}
      activeRelease={runtime?.activeRelease} running={runtime?.state === "running"}
      onRefresh={() => action(() => loadReleases(selected.id))}
      onSelect={standalone && canSelect ? release => action(() => restoreCandidateSource(controller, release)) : undefined} />
  </>
}
