import { expect, it, vi } from "vitest"
import { editRequirement, readRequirements, verifiedResolvedLock } from "@/app/projects/node-requirements-draft"
import { changeRequirements, resolveRequirements } from "@/app/projects/actions/node-requirements-actions"
import type { SelectedNodeController } from "@/app/projects/state/use-node-project-controller"

const pkg = { name: "fixture", version: "1.0.0", scripts: { start: "node server.mjs" }, dependencies: { "is-odd": "3.0.1" } }
const lock = { name: "fixture", version: "1.0.0", lockfileVersion: 3, packages: {
  "": { name: "fixture", version: "1.0.0", dependencies: pkg.dependencies },
  "node_modules/is-odd": { version: "3.0.1", resolved: "https://registry.npmjs.org/is-odd/-/is-odd-3.0.1.tgz", integrity: "sha512-" + "A".repeat(86) + "==" },
} }
const manifest = JSON.stringify(pkg)
const lockfile = JSON.stringify(lock)

it("edits only declared requirements and distinguishes stale locks from compatible ones", () => {
  expect(readRequirements(manifest, lockfile).compatible).toBe(true)
  const added = editRequirement(manifest, "devDependencies", "vite", "^7.0.0")
  expect(JSON.parse(added)).toEqual({ ...pkg, devDependencies: { vite: "^7.0.0" } })
  expect(readRequirements(added, lockfile).compatible).toBe(false)
  expect(JSON.parse(editRequirement(added, "devDependencies", "vite", null))).toEqual(pkg)
  expect(readRequirements(manifest, lockfile).rows[0]?.locked).toBe("3.0.1")
  expect(() => verifiedResolvedLock(added, lock)).toThrow()
})

function controller() {
  const calls = {
    selected: { id: "node-" + "a".repeat(32), candidateRelease: null, deploymentCount: 0 },
    manifest,
    getJson: vi.fn(),
    setManifest: vi.fn(), setLockfile: vi.fn(), setSourceOrigin: vi.fn(), setEditorDirty: vi.fn(),
    setGithubReview: vi.fn(), resetRuntimeReviews: vi.fn(), setApproved: vi.fn(), setBuildCheck: vi.fn(),
    setPlan: vi.fn(), setPreview: vi.fn(), setExecutionEnabled: vi.fn(), setMessage: vi.fn(),
  }
  return { calls, c: calls as unknown as SelectedNodeController }
}
it("updates the draft only, invalidates reviews and resolves the exact candidate revision", async () => {
  const { calls, c } = controller()
  changeRequirements(c, manifest)
  expect(calls.setManifest).toHaveBeenCalledWith(manifest)
  expect(calls.setEditorDirty).toHaveBeenCalledWith(true)
  expect(calls.resetRuntimeReviews).toHaveBeenCalledOnce()
  expect(calls.getJson).not.toHaveBeenCalled()
  calls.getJson.mockResolvedValue({ lock: { packageLock: lock, candidateRelease: null, revision: 0 } })
  await resolveRequirements(c)
  expect(calls.getJson).toHaveBeenCalledWith("/api/v1/node-projects/" + calls.selected.id + "/resolve-lock",
    "POST", { packageJson: pkg, expectedCandidate: null, expectedRevision: 0 })
  expect(calls.setLockfile).toHaveBeenCalledWith(lockfile)
  expect(calls.setExecutionEnabled).toHaveBeenCalledWith(false)
})
it("does not apply an unverified lock response", async () => {
  const { calls, c } = controller()
  calls.getJson.mockResolvedValue({ lock: { packageLock: lock, candidateRelease: null, revision: 1 } })
  await expect(resolveRequirements(c)).rejects.toThrow("Unverified npm lock response")
  expect(calls.setLockfile).not.toHaveBeenCalled()
})
