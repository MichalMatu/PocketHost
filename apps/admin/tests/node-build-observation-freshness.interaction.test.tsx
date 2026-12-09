import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { prepareBuild, prepareDependencies } from "@/app/projects/actions/node-build-actions"
import type { BuildReview, DependencyReview } from "@/app/projects/node-project-client"
import { useNodeBuildObservation } from "@/app/projects/state/use-node-build-observation"
import type { SelectedNodeController } from "@/app/projects/state/use-node-project-controller"

afterEach(() => cleanup())

const oldRelease = "r-" + "a".repeat(32)
const newRelease = "r-" + "b".repeat(32)
const id = "node-" + "c".repeat(32)
const dependency = (release: string): DependencyReview => ({
  release, status: "review-required", dependencyCount: 1,
  installRequired: true, buildRequired: true,
  installCommand: ["npm", "ci", "--ignore-scripts", "--no-bin-links", "--no-audit", "--no-fund", "--include=dev"],
  buildCommand: ["npm", "run", "build"], blockers: [], executed: false,
})
const build = (release: string): BuildReview => ({
  release, status: "ready-to-build", dependencyCount: 1, buildRequired: true,
  dependenciesPrepared: true, artifactVerified: false, script: "node server.mjs --build", blockers: [],
})

function deferred() {
  let resolve!: (value: Record<string, unknown>) => void
  const promise = new Promise<Record<string, unknown>>(yes => { resolve = yes })
  return { promise, resolve }
}

function controller(release: string, getJson: SelectedNodeController["getJson"]) {
  const calls = {
    selected: { id, candidateRelease: release, deploymentCount: release === oldRelease ? 1 : 2 },
    ownerAuthorized: true, editorDirty: false, busy: false, getJson,
    dependencyReview: null, buildReview: null,
    setDependencyReview: vi.fn(), setDependencyApproved: vi.fn(), setDependencyInstallEnabled: vi.fn(),
    setBuildReview: vi.fn(), setBuildApproved: vi.fn(), setBuildEnabled: vi.fn(),
    setMessage: vi.fn(),
  }
  return { calls, c: calls as unknown as SelectedNodeController }
}

it("ignores delayed observations from a replaced candidate without restoring approvals", async () => {
  const depsPending = deferred()
  const buildPending = deferred()
  let current = oldRelease
  const getJson = vi.fn(async (url: string) => {
    if (current === oldRelease) return url.endsWith("/dependency-review") ? depsPending.promise : buildPending.promise
    return url.endsWith("/dependency-review")
      ? { review: dependency(newRelease), dependencyInstallEnabled: true }
      : { review: build(newRelease), buildEnabled: true }
  })
  const before = controller(oldRelease, getJson)
  const after = controller(newRelease, getJson)
  const hook = renderHook(({ c }) => useNodeBuildObservation(c, true, 0), { initialProps: { c: before.c } })
  expect(getJson).toHaveBeenCalledTimes(2)
  expect(hook.result.current.dependency).toBeNull()
  expect(hook.result.current.build).toBeNull()
  current = newRelease
  hook.rerender({ c: after.c })
  await waitFor(() => {
    expect(hook.result.current.dependency?.release).toBe(newRelease)
    expect(hook.result.current.build?.release).toBe(newRelease)
  })
  await act(async () => {
    depsPending.resolve({ review: dependency(oldRelease), dependencyInstallEnabled: true })
    buildPending.resolve({ review: build(oldRelease), buildEnabled: true })
  })
  expect(hook.result.current.dependency?.release).toBe(newRelease)
  expect(hook.result.current.build?.release).toBe(newRelease)
  expect(getJson).toHaveBeenCalledTimes(4)
  expect(getJson.mock.calls.every(call => call.length === 1)).toBe(true)
  for (const { calls } of [before, after]) {
    expect(calls.setDependencyReview).not.toHaveBeenCalled()
    expect(calls.setDependencyApproved).not.toHaveBeenCalled()
    expect(calls.setBuildReview).not.toHaveBeenCalled()
    expect(calls.setBuildApproved).not.toHaveBeenCalled()
  }
})

it("invalidates both observations when a new read returns the old release", async () => {
  const getJson = vi.fn(async (url: string) => url.endsWith("/dependency-review")
    ? { review: dependency(oldRelease), dependencyInstallEnabled: true }
    : { review: build(oldRelease), buildEnabled: true })
  const before = controller(oldRelease, getJson)
  const after = controller(newRelease, getJson)
  const hook = renderHook(({ c }) => useNodeBuildObservation(c, true, 0), { initialProps: { c: before.c } })
  await waitFor(() => expect(hook.result.current.build?.release).toBe(oldRelease))
  hook.rerender({ c: after.c })
  await waitFor(() => {
    expect(hook.result.current.dependencyStatus).toContain("Could not verify")
    expect(hook.result.current.buildStatus).toContain("Could not verify")
  })
  expect(hook.result.current.dependency).toBeNull()
  expect(hook.result.current.build).toBeNull()
  expect(getJson.mock.calls.every(call => call.length === 1)).toBe(true)
})

it.each(["dependency", "build"] as const)("rechecks the current release before explicit %s mutation", async kind => {
  const getJson = vi.fn(async () => kind === "dependency"
    ? { review: dependency(oldRelease), dependencyInstallEnabled: true }
    : { review: build(oldRelease), buildEnabled: true })
  const { calls, c } = controller(newRelease, getJson)
  await expect(kind === "dependency" ? prepareDependencies(c) : prepareBuild(c))
    .rejects.toThrow(kind === "dependency" ? "Invalid Node dependency review" : "Invalid Node build review")
  expect(getJson).toHaveBeenCalledExactlyOnceWith(
    "/api/v1/node-projects/" + id + (kind === "dependency" ? "/dependency-review" : "/build-review"),
  )
  if (kind === "dependency") {
    expect(calls.setDependencyApproved).toHaveBeenCalledWith(false)
    expect(calls.setDependencyInstallEnabled).toHaveBeenCalledWith(false)
  } else {
    expect(calls.setBuildApproved).toHaveBeenCalledWith(false)
    expect(calls.setBuildEnabled).toHaveBeenCalledWith(false)
  }
})

it("retains verified display data during a same-candidate refresh without promoting it to current review", async () => {
  const d = deferred()
  const b = deferred()
  let refreshing = false
  const getJson = vi.fn(async (url: string) => {
    const deps = url.endsWith("/dependency-review")
    if (refreshing) return deps ? d.promise : b.promise
    return deps ? { review: dependency(oldRelease), dependencyInstallEnabled: true }
      : { review: build(oldRelease), buildEnabled: true }
  })
  const { c } = controller(oldRelease, getJson)
  const hook = renderHook(({ version }) => useNodeBuildObservation(c, true, version), { initialProps: { version: 0 } })
  await waitFor(() => {
    expect(hook.result.current.displayDependency?.release).toBe(oldRelease)
    expect(hook.result.current.displayBuild?.release).toBe(oldRelease)
  })
  refreshing = true
  hook.rerender({ version: 1 })
  expect(hook.result.current.dependency).toBeNull()
  expect(hook.result.current.build).toBeNull()
  expect(hook.result.current.displayDependency?.release).toBe(oldRelease)
  expect(hook.result.current.displayBuild?.release).toBe(oldRelease)
  expect(hook.result.current.dependencyPending).toBe(true)
  expect(hook.result.current.buildPending).toBe(true)
  expect(hook.result.current.dependencyEnabled).toBe(false)
  expect(hook.result.current.buildEnabled).toBe(false)
  expect(hook.result.current.displayDependencyEnabled).toBe(true)
  expect(hook.result.current.displayBuildEnabled).toBe(true)
  await act(async () => {
    d.resolve({ review: dependency(oldRelease), dependencyInstallEnabled: true })
    b.resolve({ review: build(oldRelease), buildEnabled: true })
  })
  await waitFor(() => expect(hook.result.current.dependencyPending).toBe(false))
  expect(hook.result.current.buildPending).toBe(false)
})

it.each(["dependency", "build"] as const)("settles %s independently while the other read is pending or fails", async first => {
  const d = deferred()
  const b = deferred()
  const getJson = vi.fn(async (url: string) => url.endsWith("/dependency-review") ? d.promise : b.promise)
  const { c } = controller(oldRelease, getJson)
  const hook = renderHook(({ c }) => useNodeBuildObservation(c, true, 0), { initialProps: { c } })
  await act(async () => {
    if (first === "dependency") d.resolve({ review: dependency(oldRelease), dependencyInstallEnabled: true })
    else b.resolve({ review: build(oldRelease), buildEnabled: true })
  })
  const other = first === "dependency" ? "build" : "dependency"
  expect(hook.result.current[first]?.release).toBe(oldRelease)
  expect(hook.result.current[first + "Pending" as "dependencyPending" | "buildPending"]).toBe(false)
  expect(hook.result.current[other]).toBeNull()
  expect(hook.result.current[other + "Pending" as "dependencyPending" | "buildPending"]).toBe(true)
  hook.rerender({ c: { ...c, selected: { ...c.selected } } })
  expect(getJson).toHaveBeenCalledTimes(2)
  await act(async () => {
    // Invalid readback is a failed observation, never a successful review.
    if (other === "dependency") d.resolve({ review: dependency(newRelease) })
    else b.resolve({ review: build(newRelease) })
  })
  expect(hook.result.current[first]?.release).toBe(oldRelease)
  expect(hook.result.current[other]).toBeNull()
  expect(hook.result.current[other + "Status" as "dependencyStatus" | "buildStatus"]).toContain("Could not verify")
})

it("invalidates same-key evidence during busy operations and drops it when access is lost", async () => {
  const d = deferred()
  const b = deferred()
  let rechecking = false
  const getJson = vi.fn(async (url: string) => {
    const deps = url.endsWith("/dependency-review")
    if (rechecking) return deps ? d.promise : b.promise
    return deps ? { review: dependency(oldRelease), dependencyInstallEnabled: true }
      : { review: build(oldRelease), buildEnabled: true }
  })
  const { c } = controller(oldRelease, getJson)
  const hook = renderHook(({ c }) => useNodeBuildObservation(c, true, 0), { initialProps: { c } })
  await waitFor(() => expect(hook.result.current.buildEnabled).toBe(true))
  hook.rerender({ c: { ...c, busy: true } })
  expect(hook.result.current.build).toBeNull()
  expect(hook.result.current.displayBuild?.release).toBe(oldRelease)
  expect(hook.result.current.buildEnabled).toBe(false)
  expect(getJson).toHaveBeenCalledTimes(2)
  rechecking = true
  hook.rerender({ c })
  expect(hook.result.current.buildPending).toBe(true)
  expect(hook.result.current.build).toBeNull()
  expect(hook.result.current.displayBuild?.release).toBe(oldRelease)
  hook.rerender({ c: { ...c, ownerAuthorized: false } })
  expect(hook.result.current.displayBuild).toBeNull()
  hook.rerender({ c })
  expect(hook.result.current.displayBuild).toBeNull()
  expect(hook.result.current.buildEnabled).toBe(false)
  await act(async () => {
    d.resolve({ review: dependency(oldRelease), dependencyInstallEnabled: true })
    b.resolve({ review: build(oldRelease), buildEnabled: true })
  })
  expect(hook.result.current.buildEnabled).toBe(true)
  expect(getJson).toHaveBeenCalledTimes(6)
})
