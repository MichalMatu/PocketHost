import * as React from "react"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title }: { children: React.ReactNode; title?: string }) =>
    <main><h1>{title}</h1>{children}</main>,
}))

import ProjectsPage from "@/app/projects/page"
import { PythonArchivePanel } from "@/app/projects/python/python-archive-panel"

afterEach(() => vi.unstubAllGlobals())

it("checks Python branch heads explicitly and reviews a different pinned commit without staging", async () => {
  const id = "python-" + "7".repeat(32)
  const release = "r-" + "b".repeat(32)
  const selection = { repository: "fixture/python", commit: "a".repeat(40), directory: "app" }
  const next = { ...selection, commit: "c".repeat(40) }
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === "/api/v1/termux-admin") {
      expect(JSON.parse(String(options?.body))).toEqual({ action: "github-account", name: "branches", path: selection.repository })
      return { ok: true, json: async () => ({ branches: [
        { name: "stable", commit: selection.commit }, { name: "main", commit: next.commit },
      ], complete: true }) }
    }
    if (url.endsWith("/github/preview")) {
      expect(JSON.parse(String(options?.body))).toEqual(next)
      return { ok: true, json: async () => ({ preview: {
        ...next, paths: ["server.py"], bytes: 42, frontendBuild: null,
        plan: { entrypoints: ["server.py"], entrypoint: "server.py", requirementsFiles: [],
          requirementsFile: null, frontend: null, issues: [] },
      } }) }
    }
    if (url.endsWith("/releases/" + release)) return { ok: true, json: async () => ({ release: {
      ...selection, id: release, preparation: "not-prepared", profile: "debian12-arm64",
      initializationReviewed: false, guestPackages: [],
      source: { entrypoint: "server.py", requirementsFile: null, frontendDirectory: null },
    } }) }
    expect(url).toBe("/api/v1/python-projects/")
    expect(options?.method).not.toBe("POST")
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [{
      schema: 1, id, name: "Update fixture", kind: "python", createdAt: "2026-12-10T00:00:00Z",
      candidateRelease: release, state: "not-provisioned", port: null,
      activeRelease: null, lastGoodRelease: null, previousGoodRelease: null,
    }] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=source"]}><ProjectsPage /></MemoryRouter>)
  // A8 must settle the catalog and staged-release reads before the branch action appears.
  await waitFor(() => {
    expect(fetcher.mock.calls.map(([url]) => url)).toContain("/api/v1/python-projects/" + id + "/releases/" + release)
    expect(screen.getByLabelText("Staged source")).toBeTruthy()
  }, { timeout: 5000, onTimeout: error => new Error(
    error.message + "\nRequests: " + JSON.stringify(fetcher.mock.calls.map(([url]) => url)) +
    "\nVisible text: " + document.body.textContent?.slice(0, 1800),
  ) })
  const check = screen.getByRole("button", { name: "Check GitHub updates" })
  expect(fetcher.mock.calls.filter(([url]) => url === "/api/v1/termux-admin")).toHaveLength(0)
  fireEvent.click(check)
  const branch = await screen.findByRole("combobox", { name: "Branch" })
  fireEvent.change(branch, { target: { value: "stable" } })
  expect(screen.getByText("Selected branch matches the staged commit.")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Review update" })).toBeNull()
  fireEvent.change(branch, { target: { value: "main" } })
  fireEvent.click(screen.getByRole("button", { name: "Review update" }))
  await screen.findByRole("button", { name: "Save configuration & continue" })
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST").map(([url]) => url)).toEqual([
    "/api/v1/termux-admin", "/api/v1/python-projects/github/preview",
  ])
})


it("keeps a refused Python archive visible and blocks retry until refresh", async () => {
  const id = "python-" + "7".repeat(32)
  const name = "FR04D QA Python"
  const identity = { schema: 1, id, name, kind: "python", createdAt: "2026-12-10T00:00:00Z",
    candidateRelease: null, state: "not-provisioned", port: null, activeRelease: null, lastGoodRelease: null, previousGoodRelease: null }
  const root = "/api/v1/python-projects/"
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      expect(url).toBe(root + id + "/archive")
      return { ok: false, status: 409 }
    }
    expect(url).toBe(root)
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [identity] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=settings"]}><ProjectsPage /></MemoryRouter>)
  const archive = await screen.findByRole("button", { name: "Archive project" }) as HTMLButtonElement
  expect(screen.queryByRole("button", { name: "Delete permanently" })).toBeNull()
  fireEvent.click(archive)
  fireEvent.click(await screen.findByRole("button", { name: "Archive", exact: true }))
  await waitFor(() => {
    expect(archive.disabled).toBe(true)
    expect(screen.queryByText("Stop and verify the project before continuing.")).toBeNull()
  })
  expect(screen.getByRole("heading", { name })).toBeTruthy()
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "DELETE")).toHaveLength(0)
})

it("keeps verification next to the disabled archive for an unknown Python runtime", () => {
  const stop = vi.fn()
  const archive = vi.fn()
  const release = "r-" + "a".repeat(32)
  render(<PythonArchivePanel project={{ schema: 1, id: "python-" + "7".repeat(32),
    name: "Fixture", kind: "python", createdAt: "2026-12-10T00:00:00Z",
    candidateRelease: release, activeRelease: release, lastGoodRelease: null, previousGoodRelease: null,
    state: "unknown", port: 19400, metrics: null }} token="" enabled onBusy={vi.fn()} onArchived={archive}
    stopAction={<button onClick={stop}>Stop and verify</button>} refreshVersion={0} />)
  const button = screen.getByRole("button", { name: "Archive project" }) as HTMLButtonElement
  expect(button.disabled).toBe(true)
  expect(button.getAttribute("aria-describedby")).toBe(screen.getByText("Use Stop and verify before archiving.").id)
  fireEvent.click(screen.getByRole("button", { name: "Stop and verify" }))
  expect(stop).toHaveBeenCalledOnce()
  expect(archive).not.toHaveBeenCalled()
})
