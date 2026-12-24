import * as React from "react"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title }: { children: React.ReactNode; title?: string }) =>
    <main><h1>{title}</h1>{children}</main>,
}))

import ProjectsPage from "@/app/projects/page"
import { applyPythonDeployment, type PythonProject } from "@/app/projects/python/python-project-client"

afterEach(() => vi.unstubAllGlobals())

it.each(["delayed", "changed", "timeout"] as const)("reconciles delayed runit attachment without replay (%s)", async scenario => {
  const id = "python-" + "7".repeat(32)
  const release = "r-" + "8".repeat(32)
  const draft: PythonProject = { schema: 1, id, name: "Runit fixture", kind: "python",
    createdAt: "2026-12-11T00:00:00Z", candidateRelease: release, state: "not-provisioned",
    port: null, activeRelease: null, lastGoodRelease: null, previousGoodRelease: null, metrics: null }
  const pending: PythonProject = { ...draft, state: "unknown", port: 19401, activeRelease: release }
  let reads = 0
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      expect(url).toBe("/api/v1/python-projects/" + id + "/provision")
      return { ok: true, json: async () => ({ project: pending }) }
    }
    expect(url).toBe("/api/v1/python-projects/")
    reads++
    const row = scenario === "changed" ? { ...pending, name: "Changed fixture" } :
      scenario === "delayed" && reads === 12 ? { ...pending, state: "stopped" } : pending
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [row] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  vi.useFakeTimers()
  try {
    const result = applyPythonDeployment(draft, "provision", "").then(
      catalog => ({ catalog, error: null }), error => ({ catalog: null, error }),
    )
    await vi.runAllTimersAsync()
    const observed = await result
    if (scenario === "delayed") {
      expect(observed.catalog?.projects[0]?.state).toBe("stopped")
      expect(reads).toBe(12)
    } else {
      expect(observed.error).toBeInstanceOf(Error)
      if (scenario === "changed") expect(reads).toBe(1)
      else { expect(reads).toBeGreaterThan(8); expect(reads).toBeLessThanOrEqual(31) }
    }
    expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
  } finally { vi.useRealTimers() }
})

it("checks and starts an unknown last-good Python release with one explicit write", async () => {
  const id = "python-" + "7".repeat(32)
  const release = "r-" + "8".repeat(32)
  const project: PythonProject = { schema: 1, id, name: "Recovery fixture", kind: "python",
    createdAt: "2026-12-11T00:00:00Z", candidateRelease: release, state: "unknown",
    port: 19401, activeRelease: release, lastGoodRelease: release, previousGoodRelease: null, metrics: null }
  let recovered = false
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      expect(url).toBe("/api/v1/python-projects/" + id + "/recover-start")
      expect(JSON.parse(String(options.body))).toEqual({ expectedRelease: release, approved: true })
      recovered = true
      return { ok: true, json: async () => ({ project: { ...project, state: "running" } }) }
    }
    if (url.endsWith("/health")) return { ok: true, json: async () => ({ health: {
      projectId: id, release, port: 19401, ready: true, lanPort: 19401,
    } }) }
    expect(url).toBe("/api/v1/python-projects/")
    return { ok: true, json: async () => ({ accessMode: "trusted-lan",
      projects: [{ ...project, state: recovered ? "running" : "unknown" }] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=overview"]}><ProjectsPage /></MemoryRouter>)
  // The lazily loaded A8 workspace can still be showing its skeleton at one second.
  await screen.findByRole("heading", { name: project.name }, { timeout: 5000 })
  const button = await screen.findByRole("button", { name: "Check and start" })
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(button)
  await screen.findByRole("button", { name: "Restart" })
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
})

it.each(["publication", "refused", "lost", "unavailable"] as const)("keeps Python Start recovery explicit without replay (%s)", async mode => {
  const id = "python-" + "7".repeat(32)
  const release = "r-" + "8".repeat(32)
  const project: PythonProject = { schema: 1, id, name: "Start response fixture", kind: "python",
    createdAt: "2026-12-11T00:00:00Z", candidateRelease: release, state: "stopped",
    port: 19401, activeRelease: release, lastGoodRelease: release, previousGoodRelease: null, metrics: null }
  let started = false
  let posts = 0
  let catalogReads = 0
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      expect(url).toBe("/api/v1/python-projects/" + id + "/start")
      expect(JSON.parse(String(options.body))).toEqual({ expectedRelease: release, approved: true })
      posts++
      if (mode === "publication") return { ok: false, status: 409, json: async () => ({ error: "python-publication-blocks-runtime" }) }
      if (mode === "refused") return { ok: false, status: 409, json: async () => ({ error: "python-project-operation-refused" }) }
      started = true
      throw new TypeError("Synthetic lost reply after commit")
    }
    if (url.endsWith("/health")) return { ok: true, json: async () => ({ health: {
      projectId: id, release, port: 19401, ready: true, lanPort: 19401,
    } }) }
    expect(url).toBe("/api/v1/python-projects/")
    catalogReads++
    if (started && mode === "unavailable") return { ok: false, status: 503 }
    return { ok: true, json: async () => ({ accessMode: "trusted-lan",
      projects: [{ ...project, state: started ? "running" : "stopped" }] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=overview"]}><ProjectsPage /></MemoryRouter>)
  const button = await screen.findByRole("button", { name: "Start", exact: true })
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false))
  const before = catalogReads
  fireEvent.click(button)
  await screen.findByText(mode === "publication" ? "Start was blocked until public access is confirmed off." : "Start not confirmed. Refresh this project to check its current state and local address before trying again.")
  await waitFor(() => expect((screen.getByRole("button", { name: "Start", exact: true }) as HTMLButtonElement).disabled).toBe(true))
  expect(posts).toBe(1)
  expect(catalogReads).toBe(before)
  expect(started).toBe(mode === "lost" || mode === "unavailable")
  if (mode === "lost" || mode === "unavailable") {
    expect(screen.queryByRole("button", { name: "Open application" })).toBeNull()
    fireEvent.click(await screen.findByRole("button", { name: "Check application" }))
    await waitFor(() => expect(catalogReads).toBeGreaterThan(before))
    if (mode === "lost") {
      const open = await screen.findByRole("button", { name: "Open application" }) as HTMLButtonElement
      await waitFor(() => expect(open.disabled).toBe(false))
      expect(await screen.findByRole("button", { name: "Stop", exact: true })).toBeTruthy()
      const opener = vi.spyOn(window, "open").mockImplementation(() => null)
      try {
        fireEvent.click(open)
        expect(opener).toHaveBeenCalledWith("http://" + window.location.hostname + ":19401/", "_blank", "noopener,noreferrer")
      } finally { opener.mockRestore() }
    } else {
      await waitFor(() => expect(screen.queryByRole("button", { name: "Start", exact: true })).toBeNull())
      expect(screen.queryByRole("button", { name: "Open application" })).toBeNull()
      expect(await screen.findByRole("button", { name: "Check application" })).toBeTruthy()
    }
    expect(posts).toBe(1)
  }
})
