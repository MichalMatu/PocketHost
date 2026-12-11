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
  const button = await screen.findByRole("button", { name: "Check and start" })
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(button)
  await screen.findByRole("button", { name: "Restart" })
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
})
