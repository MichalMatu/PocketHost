import { api } from "../node-project-client"
import { verifiedResolvedLock } from "../node-requirements-draft"
import type { SelectedNodeController } from "../state/use-node-project-controller"

function invalidateRequirements(controller: SelectedNodeController) {
  controller.setSourceOrigin("edited")
  controller.setEditorDirty(true)
  controller.setGithubReview(null)
  controller.resetRuntimeReviews()
  controller.setApproved(false)
  controller.setBuildCheck(null)
  controller.setPlan(null)
  controller.setPreview(null)
  controller.setExecutionEnabled(false)
}
export function changeRequirements(controller: SelectedNodeController, manifest: string) {
  controller.setManifest(manifest)
  invalidateRequirements(controller)
}
export async function resolveRequirements(controller: SelectedNodeController) {
  const { selected, manifest, getJson } = controller
  const result = await getJson(api + "/" + selected.id + "/resolve-lock", "POST", {
    packageJson: JSON.parse(manifest),
    expectedCandidate: selected.candidateRelease,
    expectedRevision: selected.deploymentCount,
  })
  const lock = result.lock as Record<string, unknown> | undefined
  if (!lock || lock.candidateRelease !== selected.candidateRelease ||
      lock.revision !== selected.deploymentCount)
    throw new Error("Unverified npm lock response. Review the current project before retrying.")
  const resolved = verifiedResolvedLock(manifest, lock.packageLock)
  controller.setLockfile(resolved)
  invalidateRequirements(controller)
  controller.setMessage("npm lock resolved in the draft. Stage source before reviewing installation. No packages installed.")
}
