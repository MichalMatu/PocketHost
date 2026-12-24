import type { LocalNodeArtifact } from "@/lib/node-source-import"
import { NODE_ENTRY_SOURCE_BYTES, NODE_SOURCE_ENVELOPE_BYTES, nodeSourceEnvelopeBytes } from "../../../../../../src/shared/node-source-capacity.ts"
import { api, validatedExtras, validatedAssets, validProject, nodeSourceWriteMatchesReadback } from "../node-project-client"
import { verifiedCompactCandidate, verifiedArtifactReview, sameArtifactInventory, sameLocalArtifactInventory, type LocalArtifactStage } from "../node-artifact-client"
import type { GitHubNodeSelection } from "@/app/hosting/github-node-selection"
import type { SelectedNodeController } from "../state/use-node-project-controller"

function assertSourceEnvelope(
  manifest: string, lock: string, entry: string,
  extras: Record<string, string>, assets: Record<string, string>, message: string,
) {
  if (!entry.trim() || entry.includes("\0") ||
      new Blob([entry]).size > NODE_ENTRY_SOURCE_BYTES ||
      nodeSourceEnvelopeBytes(manifest, lock, entry, extras, assets) > NODE_SOURCE_ENVELOPE_BYTES)
    throw new Error(message)
}

export async function reviewGithubSource(controller: SelectedNodeController, selection?: GitHubNodeSelection) {
  // The pinned artifact route verifies the actual manifest and root on the host. This client hint grants no authority.
  if (selection?.artifactOnly) return reviewGithubArtifact(controller, selection)
  const { getJson, selected, githubRepository, setGithubReview, setMessage, setExtraFiles, setAssetFiles, setManifest, setLockfile, setSource, setSourceOrigin, setApproved, setBuildCheck, setPlan, setPreview, setDependencyReview, setExecutionEnabled, setEditorDirty } = controller
  const repository = selection?.repository ?? githubRepository.trim()
  const result = await getJson(api + "/github/preview", "POST", selection ?? { repository })
  const data = result.preview as Record<string, unknown> | undefined
  const contents = data?.source as Record<string, unknown> | undefined
  if (selection?.draftWithoutLock === true) {
    if (!data || data.draftWithoutLock !== true || data.plan !== null ||
        data.repository !== selection.repository || data.commit !== selection.commit || data.directory !== selection.directory ||
        !contents || !contents.packageJson || typeof contents.packageJson !== "object" || Array.isArray(contents.packageJson) ||
        contents.packageLock !== null || typeof contents.serverSource !== "string" ||
        !contents.serverSource.trim() || new Blob([contents.serverSource]).size > NODE_ENTRY_SOURCE_BYTES)
      throw new Error("Invalid GitHub missing-lock draft preview")
    const extras = validatedExtras(contents.extraFiles)
    const assets = validatedAssets(contents.assetFiles)
    const draftManifest = JSON.stringify(contents.packageJson, null, 2)
    assertSourceEnvelope(JSON.stringify(contents.packageJson), "", contents.serverSource, extras, assets, "GitHub Node draft source exceeds limit")
    controller.setArtifactReview(null); controller.setCompactCandidate(null)
    setManifest(draftManifest); setLockfile(""); setSource(contents.serverSource)
    setExtraFiles(extras); setAssetFiles(assets); setSourceOrigin("github")
    controller.resetRuntimeReviews()
    setGithubReview(null); setApproved(false); setBuildCheck(null); setPlan(null); setPreview(null)
    setDependencyReview(null); setExecutionEnabled(false); setEditorDirty(true)
    setMessage("Pinned GitHub draft loaded without a lockfile. Resolve npm lock in Dependencies & build before staging. No code executed.")
    return
  }
  if (data?.draftWithoutLock === true) throw new Error("Unexpected missing-lock draft preview")
  const sourcePlan = data?.plan as Record<string, unknown> | undefined
  const commands = sourcePlan?.commands as Record<string, unknown> | undefined
  if (!data || !sourcePlan || !commands ||
      typeof sourcePlan.dependencyCount !== "number" ||
      !Number.isSafeInteger(sourcePlan.dependencyCount) ||
      (sourcePlan.dependencyCount as number) < 0 ||
      (sourcePlan.dependencyCount as number) > 500 ||
      (commands.build !== null &&
       (!Array.isArray(commands.build) ||
        commands.build.length !== 3 ||
        commands.build.join(" ") !== "npm run build")) ||
      data.repository !== repository ||
      (selection !== undefined && (data.commit !== selection.commit || data.directory !== selection.directory)) ||
      typeof data.commit !== "string" || !/^[a-f0-9]{40}$/.test(data.commit) ||
      !contents || typeof contents.packageJson !== "object" ||
      !contents.packageJson || Array.isArray(contents.packageJson) ||
      typeof contents.packageLock !== "object" ||
      !contents.packageLock || Array.isArray(contents.packageLock) ||
      typeof contents.serverSource !== "string" ||
      !contents.serverSource.trim() || new Blob([contents.serverSource]).size > NODE_ENTRY_SOURCE_BYTES)
    throw new Error("Invalid GitHub Node source preview")
  const fetchedExtras = validatedExtras(contents.extraFiles)
  const fetchedAssets = validatedAssets(contents.assetFiles)
  assertSourceEnvelope(JSON.stringify(contents.packageJson), JSON.stringify(contents.packageLock), contents.serverSource, fetchedExtras, fetchedAssets, "GitHub Node source exceeds limit")
  const changed = ["package.json", "package-lock.json", "server.mjs"]
  let comparisonUnavailable = false
  if (selected.candidateRelease) {
    // Compare only with attested on-host source, never the editor buffer.
    const current = await getJson(api + "/" + selected.id + "/source")
    const raw = current.source as Record<string, unknown> | undefined
    if (raw?.kind === "artifact") {
      try {
        verifiedCompactCandidate(raw, selected.candidateRelease, selected.deploymentCount)
      } catch {
        throw new Error("Could not verify current staged Node source")
      }
      comparisonUnavailable = true
      changed.splice(0, changed.length, "Exact comparison unavailable")
    } else {
      let staged: ReturnType<typeof validatedCandidateSource>
      try {
        staged = validatedCandidateSource(current.source, selected.candidateRelease)
        if (JSON.stringify(JSON.parse(staged.manifest)) ===
            JSON.stringify(contents.packageJson)) changed.splice(changed.indexOf("package.json"), 1)
        if (JSON.stringify(JSON.parse(staged.lockfile)) ===
            JSON.stringify(contents.packageLock)) changed.splice(changed.indexOf("package-lock.json"), 1)
        if (staged.source === contents.serverSource)
          changed.splice(changed.indexOf("server.mjs"), 1)
      } catch {
        throw new Error("Could not verify current staged Node source")
      }
      if (JSON.stringify(staged.extraFiles) !== JSON.stringify(fetchedExtras))
        changed.push("frontend files")
      if (JSON.stringify(staged.assetFiles) !== JSON.stringify(fetchedAssets))
        changed.push("binary assets")
      if (!changed.length) {
        if (selection) {
          applyCandidateSource(controller, staged)
          setMessage("Selected GitHub source matches the current staged candidate. Verified source loaded into editor; no process changed.")
        } else {
          setGithubReview(null)
          setMessage("GitHub commit " + data.commit.slice(0, 12) +
            " matches the current staged source. No update needed.")
        }
        return
      }
    }
  }
  controller.setArtifactReview(null); controller.setCompactCandidate(null)
  setGithubReview({
    repository: data.repository as string,
    commit: data.commit,
    changed,
    dependencies: sourcePlan.dependencyCount as number,
    buildRequired: commands.build !== null,
    extraCount: Object.keys(fetchedExtras).length,
    assetCount: Object.keys(fetchedAssets).length,
  })
  setExtraFiles(fetchedExtras)
  setAssetFiles(fetchedAssets)
  setManifest(JSON.stringify(contents.packageJson, null, 2))
  setLockfile(JSON.stringify(contents.packageLock, null, 2))
  setSource(contents.serverSource)
  setSourceOrigin("github")
  setApproved(false); setBuildCheck(null); setPlan(null); setPreview(null)
  setDependencyReview(null)
  setExecutionEnabled(false); setEditorDirty(true)
  setMessage(comparisonUnavailable
    ? "Current staged source uses a verified file inventory. Exact comparison unavailable; review and stage the selected source to preserve the previous release."
    : "GitHub commit " + data.commit.slice(0, 12) +
      " contains changes. Review and stage to preserve the previous release.")
}

function validatedCandidateSource(raw: unknown, release: string | null) {
  const value = raw as Record<string, unknown> | undefined
  const message = "Invalid verified candidate source"
  if (!value || !release || value.release !== release ||
    typeof value.manifest !== "string" || typeof value.lockfile !== "string" ||
    typeof value.serverSource !== "string")
    throw new Error(message)
  const extraFiles = validatedExtras(value.extraFiles)
  const assetFiles = validatedAssets(value.assetFiles)
  assertSourceEnvelope(value.manifest, value.lockfile, value.serverSource, extraFiles, assetFiles, message)
  for (const raw of [value.manifest, value.lockfile]) {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(message)
  }
  return {
    kind: "editor" as const, manifest: value.manifest, lockfile: value.lockfile, source: value.serverSource,
    extraFiles, assetFiles,
  }
}

export async function readCandidateSource(getJson: SelectedNodeController["getJson"], id: string, release: string | null, revision: number) {
  const response = await getJson(api + "/" + id + "/source")
  const value = response.source as Record<string, unknown> | undefined
  return value?.kind === "artifact" ? verifiedCompactCandidate(value, release, revision) : validatedCandidateSource(value, release)
}

export function applyCandidateSource(controller: SelectedNodeController, value: Awaited<ReturnType<typeof readCandidateSource>>) {
  const { setManifest, setLockfile, setSource, setSourceOrigin, setExtraFiles, setAssetFiles, setApproved, setBuildCheck, setPreview, setEditorDirty, setGithubReview, setDependencyReview } = controller
  controller.setArtifactReview(null)
  controller.setCompactCandidate(value.kind === "artifact" ? value : null)
  if (value.kind === "artifact") {
    setManifest(""); setLockfile(""); setSource(""); setExtraFiles({}); setAssetFiles({})
    setSourceOrigin("artifact-staged")
  } else {
    setManifest(value.manifest); setLockfile(value.lockfile)
    setSource(value.source); setSourceOrigin("staged"); setExtraFiles(value.extraFiles)
    setAssetFiles(value.assetFiles)
  }
  setApproved(false)
  setBuildCheck(null); setPreview(null); setEditorDirty(false); setGithubReview(null)
  setDependencyReview(null)
}

export async function loadCandidateSource(controller: SelectedNodeController) {
  const { getJson, selected, setMessage } = controller
  const verified = await readCandidateSource(getJson, selected.id, selected.candidateRelease, selected.deploymentCount)
  applyCandidateSource(controller, verified)
  setMessage(verified.kind === "artifact" ? "Verified staged file inventory; no process changed." : "Verified staged source loaded into editor; no process changed.")
}

export async function reviewGithubArtifact(controller: SelectedNodeController, selection: GitHubNodeSelection) {
  if (selection.draftWithoutLock) throw new Error("Resolve the npm lock before reviewing a larger source")
  const { getJson, selected } = controller
  const pinned = { repository: selection.repository, commit: selection.commit, directory: selection.directory }
  const response = await getJson(api + "/github/preview", "POST", { ...pinned, artifact: true })
  const review = verifiedArtifactReview(response.preview, pinned)
  if (selected.candidateRelease) {
    const current = await readCandidateSource(getJson, selected.id, selected.candidateRelease, selected.deploymentCount)
    if (current.kind === "artifact" && sameArtifactInventory(current, review)) {
      applyCandidateSource(controller, current)
      controller.setMessage("Selected inventory matches the verified candidate. No process changed.")
      return
    }
  }
  retainArtifactReview(controller, review)
  controller.setMessage("Pinned file inventory reviewed. Validate and stage to verify source bytes; nothing runs.")
}

export function reviewLocalArtifact(controller: SelectedNodeController, artifact: LocalNodeArtifact) {
  retainArtifactReview(controller, { ...artifact, attempted: false })
  controller.setMessage("Local file inventory reviewed. Validate and stage to verify source bytes; nothing runs.")
}

function retainArtifactReview(controller: SelectedNodeController, review: import("../node-artifact-client").NodeArtifactReview) {
  const { selected } = controller
  controller.setArtifactReview({ ...review, projectId: selected.id, expectedCandidate: selected.candidateRelease, expectedRevision: selected.deploymentCount,
    expectedPreviousCandidate: selected.previousCandidate, expectedActiveRelease: selected.activeRelease })
  controller.setCompactCandidate(null); controller.setGithubReview(null)
  controller.setManifest(""); controller.setLockfile(""); controller.setSource(""); controller.setExtraFiles({}); controller.setAssetFiles({})
  controller.setSourceOrigin("artifact-review"); controller.setEditorDirty(true)
  controller.resetRuntimeReviews()
  controller.setApproved(false); controller.setBuildCheck(null); controller.setPlan(null)
  controller.setPreview(null); controller.setExecutionEnabled(false)
}

async function stageReviewedArtifact(controller: SelectedNodeController) {
  const { artifactReview: review, selected, getJson } = controller
  if (!review || review.projectId !== selected.id || review.expectedCandidate !== selected.candidateRelease || review.expectedRevision !== selected.deploymentCount)
    throw new Error("The draft changed. Review the selected inventory again before staging.")
  const local = "frame" in review ? review : null
  if (local?.attempted) throw new Error("Check the previous stage before retrying.")
  if (local) controller.setArtifactReview({ ...local, attempted: true })
  let acknowledged: unknown
  try {
    const expected = { expectedCandidate: selected.candidateRelease, expectedRevision: selected.deploymentCount }
    const body = "frame" in review
      ? { kind: "local-node-artifact", frame: review.frame, ...expected } satisfies LocalArtifactStage
      : { repository: review.repository, commit: review.commit, directory: review.directory, inventoryDigest: review.inventoryDigest, ...expected }
    const result = await getJson(api + "/" + selected.id + "/stage-artifact", "POST", body)
    if (!validProject(result.project)) throw new Error("Invalid stage response")
    acknowledged = result.project
    if ("frame" in review) controller.setArtifactReview({ ...review, attempted: true, acknowledged })
  } catch {
    // POST may already have committed: never replay it.
    acknowledged = undefined
  }
  await confirmReviewedArtifact(local ? { ...controller, artifactReview: { ...local, attempted: true, acknowledged } } : controller, acknowledged)
}

// Read only: a lost response must be reconciled against the retained, reviewed attempt,
// not a fresh GitHub fetch or another stage request.
export async function confirmReviewedArtifact(controller: SelectedNodeController, acknowledged?: unknown) {
  const { artifactReview: review, selected, getJson, refresh } = controller
  if (!review || review.projectId !== selected.id) throw new Error("Review the selected inventory first.")
  if ("frame" in review && !review.attempted && !validProject(acknowledged))
    throw new Error("Stage the reviewed source first.")
  const receipt = acknowledged ?? ("frame" in review ? review.acknowledged : undefined)
  try {
    const catalog = await refresh()
    const observed = catalog.find(project => project.id === selected.id)
    if (!observed?.candidateRelease) throw new Error("Missing candidate")
    const same = observed.candidateRelease === review.expectedCandidate &&
      observed.deploymentCount === review.expectedRevision && observed.previousCandidate === review.expectedPreviousCandidate
    const advanced = observed.candidateRelease !== review.expectedCandidate &&
      observed.deploymentCount === review.expectedRevision + 1 && observed.previousCandidate === review.expectedCandidate
    if (observed.activeRelease !== review.expectedActiveRelease || (!same && !advanced) || (validProject(receipt) && !nodeSourceWriteMatchesReadback(selected.id, receipt, catalog)))
      throw new Error("Candidate revision changed")
    const verified = await readCandidateSource(getJson, selected.id, observed.candidateRelease, observed.deploymentCount)
    if (verified.kind !== "artifact" || ("frame" in review
      ? !sameLocalArtifactInventory(verified, review, validProject(receipt))
      : !sameArtifactInventory(verified, review))) throw new Error("Candidate inventory changed")
    await Promise.all([controller.loadReleases(selected.id), controller.loadRuntime(selected.id)])
    applyCandidateSource(controller, verified)
    controller.setMessage("Verified selected inventory is staged. No application was started.")
  } catch {
    controller.invalidateRead(); controller.beginInspection(); controller.resetLogs()
    controller.setApproved(false); controller.setPreview(null)
    throw new Error("Node artifact stage is unconfirmed. Check the current staged source before retrying.")
  }
}

export async function stageCandidateSource(controller: SelectedNodeController) {
  if (controller.sourceOrigin === "artifact-review") return stageReviewedArtifact(controller)
  const { getJson, selected, manifest, lockfile, source, extraFiles, assetFiles, refresh, invalidateRead, beginInspection, resetLogs, setApproved, setPreview, loadReleases, loadRuntime, setBuildCheck, setEditorDirty, setGithubReview, setSourceOrigin, setMessage } = controller
  const data = await getJson(api + "/" + selected.id + "/stage", "POST", {
    packageJson: JSON.parse(manifest) as unknown,
    packageLock: JSON.parse(lockfile) as unknown,
    serverSource: source,
    ...(Object.keys(extraFiles).length ? { extraFiles } : {}),
    ...(Object.keys(assetFiles).length ? { assetFiles } : {}),
    expectedCandidate: selected.candidateRelease,
    expectedRevision: selected.deploymentCount,
  })
  if (!validProject(data.project)) throw new Error("Invalid stage response")
  const catalog = await refresh()
  if (!nodeSourceWriteMatchesReadback(selected.id, data.project, catalog)) {
    invalidateRead(); beginInspection(); resetLogs()
    setApproved(false); setPreview(null)
    throw new Error("Node source result unconfirmed. Refresh project and review the candidate before retrying.")
  }
  await Promise.all([loadReleases(selected.id), loadRuntime(selected.id)])
  setApproved(false); setBuildCheck(null); setEditorDirty(false); setGithubReview(null)
  setSourceOrigin("staged")
  setMessage(data.unchanged === true
    ? "Source matches the current verified candidate. No new release created."
    : "Source candidate staged. Review the execution plan before deploying.")
}

export async function restoreCandidateSource(controller: SelectedNodeController, release?: string) {
  const { getJson, selected, refresh, invalidateRead, beginInspection, resetLogs, setApproved, setPreview, loadReleases, loadRuntime, setGithubReview, setMessage } = controller
  const data = await getJson(api + "/" + selected.id + "/restore-candidate", "POST", {
    expectedCandidate: selected.candidateRelease,
    expectedRevision: selected.deploymentCount,
    ...(release ? { release } : {}),
  })
  if (!validProject(data.project) || (release && data.project.candidateRelease !== release))
    throw new Error("Invalid restore response")
  const catalog = await refresh()
  if (!nodeSourceWriteMatchesReadback(selected.id, data.project, catalog)) {
    invalidateRead(); beginInspection(); resetLogs()
    setApproved(false); setPreview(null)
    throw new Error("Node source result unconfirmed. Refresh project and review the candidate before retrying.")
  }
  await Promise.all([loadReleases(selected.id), loadRuntime(selected.id)])
  setApproved(false); setGithubReview(null)
  setMessage(release ? "Saved source selected as candidate. No live process was changed." : "Previous source candidate restored. No live process was changed.")
}
