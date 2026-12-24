import { expect, it, vi } from "vitest"
import { reviewGithubSource } from "@/app/projects/actions/node-source-actions"
import type { SelectedNodeController } from "@/app/projects/state/use-node-project-controller"
import { readGitHubNodeSelection } from "@/app/hosting/github-node-selection"

const selection = { repository: "fixture/private", commit: "a".repeat(40), directory: "ops" }

it("retains the pinned GitHub selection without credentials or arbitrary refs", () => {
  expect(readGitHubNodeSelection(selection)).toEqual(selection)
  const artifact = { ...selection, artifactOnly: true as const }
  expect(readGitHubNodeSelection(artifact)).toEqual(artifact)
  expect(readGitHubNodeSelection({ ...artifact, artifactOnly: false })).toBeUndefined()
  expect(readGitHubNodeSelection({ ...selection, directory: "" })).toBeTruthy()
  expect(readGitHubNodeSelection({ ...selection, commit: "main" })).toBeUndefined()
  expect(readGitHubNodeSelection({ ...selection, directory: "../ops" })).toBeUndefined()
  expect(readGitHubNodeSelection({ ...selection, token: "fixture" })).toBeUndefined()
  expect(readGitHubNodeSelection(null)).toBeUndefined()
})

it("loads only the exact pinned source into the draft and rejects a different directory", async () => {
  const preview = {
    ...selection,
    source: { packageJson: { name: "fixture" }, packageLock: { name: "fixture" }, serverSource: "console.log('fixture')" },
    plan: { dependencyCount: 0, commands: { build: null } },
  }
  const getJson = vi.fn().mockResolvedValueOnce({ preview }).mockResolvedValueOnce({ preview: { ...preview, directory: "other" } })
  const setSource = vi.fn()
  const controller = {
    getJson, selected: { candidateRelease: null }, githubRepository: "",
    setSource, setGithubReview: vi.fn(), setMessage: vi.fn(), setExtraFiles: vi.fn(),
    setAssetFiles: vi.fn(), setManifest: vi.fn(), setArtifactReview: vi.fn(), setCompactCandidate: vi.fn(), setLockfile: vi.fn(), setSourceOrigin: vi.fn(),
    setApproved: vi.fn(), setBuildCheck: vi.fn(), setPlan: vi.fn(), setPreview: vi.fn(),
    setDependencyReview: vi.fn(), setExecutionEnabled: vi.fn(), setEditorDirty: vi.fn(),
  } as unknown as SelectedNodeController
  await reviewGithubSource(controller, selection)
  expect(getJson).toHaveBeenCalledWith("/api/v1/node-projects/github/preview", "POST", selection)
  expect(setSource).toHaveBeenCalledWith(preview.source.serverSource)
  await expect(reviewGithubSource(controller, selection)).rejects.toThrow("Invalid GitHub Node source preview")
  expect(setSource).toHaveBeenCalledTimes(1)
  expect(controller.setArtifactReview).toHaveBeenCalledOnce()
  expect(controller.setArtifactReview).toHaveBeenCalledWith(null)
  expect(controller.setCompactCandidate).toHaveBeenCalledOnce()
  expect(controller.setCompactCandidate).toHaveBeenCalledWith(null)
})

it("loads an explicitly requested missing-lock draft without a fabricated lock or execution approval", async () => {
  const draft = { ...selection, draftWithoutLock: true as const }
  expect(readGitHubNodeSelection(draft)).toEqual(draft)
  expect(readGitHubNodeSelection({ ...draft, draftWithoutLock: false })).toBeUndefined()
  const preview = { ...draft, source: { packageJson: { name: "fixture" }, packageLock: null, serverSource: "console.log('fixture')" }, plan: null }
  const getJson = vi.fn().mockResolvedValueOnce({ preview }).mockResolvedValueOnce({ preview: { ...preview, plan: {} } }).mockResolvedValueOnce({ preview })
  const setLockfile = vi.fn()
  const setExecutionEnabled = vi.fn()
  const setEditorDirty = vi.fn()
  const resetRuntimeReviews = vi.fn()
  const controller = {
    getJson, selected: { candidateRelease: null }, githubRepository: "",
    setSource: vi.fn(), setGithubReview: vi.fn(), setMessage: vi.fn(), setExtraFiles: vi.fn(),
    setAssetFiles: vi.fn(), setManifest: vi.fn(), setArtifactReview: vi.fn(), setCompactCandidate: vi.fn(), setLockfile, setSourceOrigin: vi.fn(),
    setApproved: vi.fn(), setBuildCheck: vi.fn(), setPlan: vi.fn(), setPreview: vi.fn(),
    setDependencyReview: vi.fn(), setExecutionEnabled, setEditorDirty, resetRuntimeReviews,
  } as unknown as SelectedNodeController
  await reviewGithubSource(controller, draft)
  expect(setLockfile).toHaveBeenCalledWith("")
  expect(setExecutionEnabled).toHaveBeenCalledWith(false)
  expect(setEditorDirty).toHaveBeenCalledWith(true)
  expect(resetRuntimeReviews).toHaveBeenCalledOnce()
  await expect(reviewGithubSource(controller, draft)).rejects.toThrow("Invalid GitHub missing-lock draft preview")
  await expect(reviewGithubSource(controller, selection)).rejects.toThrow("Unexpected missing-lock draft preview")
  expect(setLockfile).toHaveBeenCalledOnce()
  expect(controller.setArtifactReview).toHaveBeenCalledOnce()
  expect(controller.setArtifactReview).toHaveBeenCalledWith(null)
  expect(controller.setCompactCandidate).toHaveBeenCalledOnce()
  expect(controller.setCompactCandidate).toHaveBeenCalledWith(null)
})
