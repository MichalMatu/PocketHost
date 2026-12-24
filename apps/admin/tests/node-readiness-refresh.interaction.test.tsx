import * as React from "react"
import { afterEach, expect, it, vi } from "vitest"
import { act, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import ProjectsPage from "./helpers/node-project-workflow-harness"
import { appendReadinessObservation, readinessObservationLabel, type ReadinessObservation } from "@/app/projects/node-readiness-history"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}))

afterEach(() => vi.unstubAllGlobals())

it.each([
  { caseName: "new release ready", state: "running", ready: true, foreignRelease: true },
  { caseName: "new release not ready", state: "running", ready: false, foreignRelease: true },
  { caseName: "same release stopped", state: "stopped", ready: null, foreignRelease: false },
  { caseName: "same release unknown", state: "unknown", ready: null, foreignRelease: false },
] as const)("rechecks changed Node runtime ($caseName)", async scenario => {
  const id = "node-" + "a".repeat(32)
  const release = "r-" + "b".repeat(32)
  const project = {
    id, name: "Readiness fixture", kind: "node", state: "created",
    runtime: "not-provisioned", activeRelease: null,
    candidateRelease: null, previousCandidate: null,
    deploymentCount: 0, createdAt: "2026-11-22T10:00:00Z",
  }
  let finishSecond!: (response: { ok: boolean; status: number }) => void
  const second = new Promise<{ ok: boolean; status: number }>(
    resolve => { finishSecond = resolve },
  )
  let healthReads = 0
  const requests = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === "/api/v1/node-projects")
      return { ok: true, json: async () => ({ projects: [project] }) }
    if (url.endsWith("/releases"))
      return { ok: true, json: async () => ({ releases: [] }) }
    if (url.endsWith("/runtime"))
      return { ok: true, json: async () => ({ runtime: {
        state: "running", desired: "running", port: 19232,
        activeRelease: release, lastGoodRelease: release,
        previousGoodRelease: null, history: [],
      }, executionEnabled: false }) }
    if (url.endsWith("/plan"))
      return { ok: true, json: async () => ({ plan: {
        reason: "not-staged", dependencyCount: 0,
        missingTools: [], conflicts: [],
      }, executionEnabled: false }) }
    if (url === "/api/v1/node-projects/" + id + "/health") {
      healthReads++
      if (healthReads === 2) return second
      return { ok: true, json: async () => ({ health: {
        state: healthReads === 3 ? scenario.state : "running",
        release: healthReads === 3 && scenario.foreignRelease ? "r-" + "c".repeat(32) : release,
        ready: healthReads === 3 ? scenario.ready : true,
      } }) }
    }
    throw new Error("Unexpected request: " + url + " " + String(options?.method))
  })
  vi.stubGlobal("fetch", requests)
  const user = userEvent.setup()
  render(<MemoryRouter><ProjectsPage /></MemoryRouter>)
  await user.click(await screen.findByRole("button", { name: "Readiness fixture" }))
  await waitFor(() =>
    expect((screen.getByRole("button", { name: "Check live readiness" }) as HTMLButtonElement)
      .disabled).toBe(false))
  // The detail view retains explicit readiness, without a probe on entry.
  expect(healthReads).toBe(0)
  expect(screen.getByText("Readiness observations (0/20)")).toBeTruthy()
  expect(screen.getByLabelText("Node runtime summary").textContent)
    .toContain("HTTP readiness: not checked")
  await user.click(screen.getByRole("button", { name: "Check live readiness" }))
  await waitFor(() =>
    expect(screen.getByLabelText("Node runtime summary").textContent)
      .toContain("HTTP readiness: ready"))
  expect(screen.getByText("Readiness observations (1/20)")).toBeTruthy()
  await user.click(screen.getByText("Readiness observations (1/20)"))
  expect(screen.getByLabelText("Readiness observation counts").textContent).toContain("Ready: 1")
  expect(screen.getByLabelText("Manual readiness history").textContent).toMatch(/Ready · \d+ ms check/)
  await user.click(screen.getByRole("button", { name: "Check live readiness" }))
  await waitFor(() => expect(healthReads).toBe(2))
  expect(screen.getByLabelText("Node runtime summary").textContent)
    .toContain("HTTP readiness: not checked")
  await act(async () => { finishSecond({ ok: false, status: 503 }) })
  expect(await screen.findByText("Could not load Node projects. Try Refresh.")).toBeTruthy()
  expect(screen.getByLabelText("Node runtime summary").textContent)
    .toContain("HTTP readiness: not checked")
  // A later health GET must discard the old runtime review when the release
  // changes or the same release stops/loses a known process identity.
  await waitFor(() => expect((screen.getByRole("button", { name: "Check live readiness" }) as HTMLButtonElement)
    .disabled).toBe(false))
  await user.click(screen.getByRole("button", { name: "Check live readiness" }))
  expect(await screen.findByText("Node runtime changed since review. Inspect runtime again before acting."))
    .toBeTruthy()
  expect(screen.getByLabelText("Node runtime summary").textContent).toContain("Process: Unverified")
  expect(screen.getByLabelText("Node runtime summary").textContent)
    .toContain("HTTP readiness: not checked")
  expect(healthReads).toBe(3)
  expect(screen.getByText("Readiness observations (1/20)")).toBeTruthy()
  expect(requests.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
})

it("invalidates a prior local Node preview and rejects a different running release", async () => {
  const id = "node-" + "a".repeat(32)
  const activeRelease = "r-" + "b".repeat(32)
  const otherRelease = "r-" + "c".repeat(32)
  let previewCount = 0
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === "/api/v1/node-projects")
      return { ok: true, json: async () => ({ projects: [{
        id, name: "Preview fixture", kind: "node", state: "source-staged",
        runtime: "not-provisioned", activeRelease: null,
        candidateRelease: activeRelease, previousCandidate: null,
        deploymentCount: 1, createdAt: "2026-11-22T10:00:00Z",
      }] }) }
    if (url === "/api/v1/termux-admin?mode=hosting-security") {
      expect((options?.headers as Record<string, string>)["X-PocketHost-Node-Owner"]).toBe("A".repeat(40))
      return { ok: true, json: async () => ({
        configured: true, authorized: true, mode: "protected", selectedMode: "protected",
        policyValid: true, nodeEnabled: true, pythonEnabled: true, localControl: false, restartRequired: false,
      }) }
    }
    if (url.endsWith("/releases"))
      return { ok: true, json: async () => ({ releases: [] }) }
    if (url.endsWith("/runtime"))
      return { ok: true, json: async () => ({ runtime: {
        state: "running", desired: "running", port: 19232,
        activeRelease, lastGoodRelease: activeRelease,
        previousGoodRelease: null, history: [],
      }, executionEnabled: false }) }
    if (url.endsWith("/plan"))
      return { ok: true, json: async () => ({ plan: {
        allowed: false, reason: "review-required", release: activeRelease,
        missingTools: [], conflicts: [], dependencyCount: 0,
      }, executionEnabled: false }) }
    if (url.endsWith("/preview")) {
      previewCount++
      return { ok: true, json: async () => ({ preview: {
        release: previewCount === 1 ? activeRelease : otherRelease,
        body: previewCount === 1 ? "original live response" : "outdated response",
      } }) }
    }
    throw new Error("Unexpected Node request: " + url + " " + String(options?.method))
  })
  vi.stubGlobal("fetch", fetcher)
  const user = userEvent.setup()
  render(<MemoryRouter><ProjectsPage /></MemoryRouter>)
  await user.click(await screen.findByRole("button", { name: "Preview fixture" }))
  await waitFor(() => expect(screen.getByLabelText("Node runtime summary").textContent)
    .toContain("Process: Running"))
  await user.type(screen.getByLabelText("Owner token"), "A".repeat(40))
  await user.click(screen.getByRole("button", { name: "Unlock management" }))
  await screen.findByText("Owner access unlocked.")
  const button = screen.getByRole("button", { name: "Preview local response" })
  await user.click(button)
  await waitFor(() => expect(screen.getByLabelText("Local Node response").textContent)
    .toBe("original live response"))
  await user.click(button)
  expect(await screen.findByText("Invalid private Node preview response")).toBeTruthy()
  expect(screen.queryByLabelText("Local Node response")).toBeNull()
  expect(previewCount).toBe(2)
  expect(fetcher.mock.calls.every(([, options]) => options?.method !== "POST")).toBe(true)
})

it("retains only the last 20 manual observations and distinguishes stopped, unknown and not ready", () => {
  const release = "r-" + "b".repeat(32)
  let samples: ReadinessObservation[] = []
  for (let i = 0; i < 25; i++) {
    samples = appendReadinessObservation(samples, {
      state: "running", release, ready: true, checkedAt: new Date(i * 1000).toISOString(), elapsedMs: i,
    })
  }
  expect(samples).toHaveLength(20)
  expect(samples[0]?.elapsedMs).toBe(5)
  expect(samples[19]?.elapsedMs).toBe(24)
  expect(readinessObservationLabel({ state: "running", release, ready: false })).toBe("Not ready")
  expect(readinessObservationLabel({ state: "stopped", release, ready: null })).toBe("Stopped")
  expect(readinessObservationLabel({ state: "unknown", release, ready: null })).toBe("Unverified")
  expect(readinessObservationLabel({ state: "not-provisioned", release: null, ready: null })).toBe("Not provisioned")
})
