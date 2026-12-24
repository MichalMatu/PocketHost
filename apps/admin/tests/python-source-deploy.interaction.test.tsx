import * as React from "react"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, useLocation } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title }: { children: React.ReactNode; title?: string }) =>
    <main><h1>{title}</h1>{children}</main>,
}))

import ProjectsPage from "@/app/projects/page"
import { PanelAuthContext as SourcePanelAuthContext } from "@/app/security/panel-auth-client"
import { PythonSourceReview } from "@/app/projects/python/python-source-review"

afterEach(() => vi.unstubAllGlobals())

it.each([[false, false, false], [true, false, false], [false, true, false], [false, true, true]])("stages or deploys the pinned Python source (frontend=%s, start=%s, staged first=%s)", async (frontend, start, stagedFirst) => {
  const id = "python-" + "d".repeat(32)
  const release = "r-" + "b".repeat(32)
  const selection = { repository: "fixture/python", commit: "a".repeat(40), directory: "" }
  let staged = false
  let preparation = "not-prepared"
  let state = "not-provisioned"
  const identity = () => ({ schema: 1, id, name: "Python fixture", kind: "python",
    createdAt: "2026-12-10T00:00:00Z", candidateRelease: staged ? release : null })
  const current = () => ({ ...identity(), state, port: state === "not-provisioned" ? null : 19400,
    activeRelease: state === "not-provisioned" ? null : release, lastGoodRelease: state === "running" ? release : null, previousGoodRelease: null })
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url.endsWith("/github/preview")) return { ok: true, json: async () => ({ preview: {
      ...selection, paths: frontend ? ["server.py", "frontend/package.json", "frontend/package-lock.json"] : ["server.py"], bytes: 42,
      frontendBuild: frontend ? "npm run typecheck && vite build" : null,
      frontendCommands: frontend ? { tsc: "typescript", vite: "vite" } : null,
      httpSuggestions: frontend ? { hostEnvironment: "APP_HOST", portEnvironment: "APP_PORT", readinessPath: "/api/health/ready" } : null,
      plan: { entrypoints: ["server.py"], entrypoint: "server.py", requirementsFiles: [],
        requirementsFile: null, frontend: frontend ? { directory: "frontend", npmLock: true } : null, issues: [] },
    } }) }
    if (url.endsWith("/stage")) {
      expect(JSON.parse(String(options?.body))).toEqual({
        ...selection, expectedCandidate: null,
        runtime: { source: { entrypoint: "server.py", requirementsFile: null, frontendDirectory: frontend ? "frontend" : null },
          profile: "debian12-arm64", guestPackages: [], entrypointArgs: [], initializationArgs: null },
        http: frontend ? { hostEnvironment: "APP_HOST", portEnvironment: "APP_PORT", readinessPath: "/api/health/ready" } : { hostEnvironment: "HOST", portEnvironment: "PORT", readinessPath: "/health" },
        data: { layout: "environment", bindings: [] }, frontend: frontend ? { reviewedBuildScript: "npm run typecheck && vite build", reviewedCommands: { tsc: "typescript", vite: "vite" } } : null, environment: {},
      })
      staged = true
      return { ok: true, json: async () => ({ project: identity() }) }
    }
    if (url.endsWith("/health")) return { ok: true, json: async () => ({ health: {
      projectId: id, release, port: 19400, ready: true, lanPort: 19400,
    } }) }
    if (options?.method === "POST") {
      const action = url.split("/").pop()
      const body = JSON.parse(String(options.body))
      expect(body.approved).toBe(true)
      if (action === "prepare") { expect(body.release).toBe(release); preparation = "prepared" }
      else if (action === "provision") { expect(body.release).toBe(release); expect(body.directories).toEqual(["uploads"]); state = "stopped" }
      else if (action === "start") { expect(body.expectedRelease).toBe(release); state = "running" }
      else throw Error("Unexpected action")
      return { ok: true, json: async () => ({ project: current() }) }
    }
    if (url.endsWith("/releases/" + release)) return { ok: true, json: async () => ({ release: {
      ...selection, id: release, preparation, data: { layout: "environment", bindings: [{ environment: "UPLOAD_DIR", path: "uploads", format: "path" }] }, files: ["server.py"], profile: "debian12-arm64",
      initializationReviewed: false, guestPackages: [],
      source: { entrypoint: "server.py", requirementsFile: null, frontendDirectory: null },
    } }) }
    if (url.endsWith("/releases")) return { ok: true, json: async () => ({ project: {
      ...identity(), state: "not-provisioned", port: null, activeRelease: null, lastGoodRelease: null, previousGoodRelease: null,
    }, releases: [release] }) }
    expect(url).toBe("/api/v1/python-projects/")
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [current()] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={[{ pathname: "/projects", search: "?runtime=python&project=" + id,
    state: selection }]}><ProjectsPage /></MemoryRouter>)
  const save = await screen.findByRole("button", { name: "Save configuration & continue" }, { timeout: 8000 })
  if (frontend) {
    expect((screen.getByRole("textbox", { name: "Host variable" }) as HTMLInputElement).value).toBe("APP_HOST")
    expect((screen.getByRole("textbox", { name: "Frontend build commands (command=package, one per line)" }) as HTMLTextAreaElement).value).toBe("tsc=typescript\nvite=vite")
    expect(fetcher.mock.calls.filter(([url, options]) => url.endsWith("/stage") && options?.method === "POST")).toHaveLength(0)
  }
  if (start) {
    if (stagedFirst) {
      fireEvent.click(save)
      const directories = await screen.findByRole("textbox", { name: "Data directories (optional, one per line)" }, { timeout: 8000 }) as HTMLTextAreaElement
      const original = directories.value
      const deploy = screen.getByRole("button", { name: "Deploy & start" }) as HTMLButtonElement
      fireEvent.change(directories, { target: { value: "-c\nprint('not a folder')" } })
      expect(directories.getAttribute("aria-invalid")).toBe("true")
      expect(screen.getByRole("alert").textContent).toContain("Don’t paste commands here")
      expect(deploy.disabled).toBe(true)
      fireEvent.click(deploy)
      expect(fetcher.mock.calls.filter(([url, options]) => url.endsWith("/provision") && options?.method === "POST")).toHaveLength(0)
      fireEvent.change(directories, { target: { value: original } })
      expect(deploy.disabled).toBe(false)
    }
    const deploy = await screen.findByRole("button", { name: "Deploy & start" }, { timeout: 8000 })
    fireEvent.click(deploy)
    await screen.findByText("HTTP readiness: Ready", undefined, { timeout: 8000 })
    expect(fetcher.mock.calls.filter(([url, options]) => url.includes(id) && options?.method === "POST")
      .map(([url]) => url.split("/").pop())).toEqual(["stage", "prepare", "provision", "start"])
    return
  }
  fireEvent.click(save)
  await waitFor(() => expect(screen.getByRole("tab", { name: "Deployments" }).getAttribute("aria-selected")).toBe("true"))
  expect(staged).toBe(true)
  fireEvent.click(screen.getByRole("tab", { name: "Source" }))
  await screen.findByLabelText("Staged source")
  expect(screen.getByText(selection.repository)).toBeTruthy()
  expect(screen.getByText(selection.commit)).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Save configuration & continue" })).toBeNull()
  expect(screen.getByRole("button", { name: "Change source" })).toBeTruthy()
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST").map(([url]) => url)).toEqual([
    "/api/v1/python-projects/github/preview", "/api/v1/python-projects/" + id + "/stage",
  ])
}, 15000)

it("takes Python source setup to the actual GitHub connection workspace", async () => {
  function LocationProbe() { return <output>{useLocation().pathname}</output> }
  const fetcher = vi.fn(async () => ({ ok: true, json: async () => ({ configured: false, login: null }) }))
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&tab=source"]}>
    <PythonSourceReview initial={null} token="" enabled /><LocationProbe />
  </MemoryRouter>)
  const manage = await screen.findByRole("button", { name: "Manage GitHub connection" }) as HTMLButtonElement
  await waitFor(() => expect(manage.disabled).toBe(false))
  fireEvent.click(manage)
  expect(screen.getByText("/github")).toBeTruthy()
  expect(fetcher.mock.calls).toHaveLength(1)
})

it("retries a failed staged-source read without changing the candidate, repository or directory", async () => {
  const id = "python-" + "1".repeat(32)
  const candidate = "r-" + "2".repeat(32)
  const commit = "3".repeat(40)
  const route = "/api/v1/python-projects/" + id + "/releases/" + candidate
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    expect(url).toBe(route)
    expect(options?.method ?? "GET").toBe("GET")
    if (fetcher.mock.calls.length === 1) return { ok: false, status: 503 }
    return { ok: true, json: async () => ({ release: {
      id: candidate, repository: "fixture/source", commit, directory: "services/python",
      preparation: "prepared", initializationReviewed: false, guestPackages: [],
      profile: "debian12-arm64", source: { entrypoint: "server.py", requirementsFile: null, frontendDirectory: null },
    } }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter><PythonSourceReview enabled token="" initial={null} project={{
    id, candidateRelease: candidate, activeRelease: candidate, lastGoodRelease: candidate, previousGoodRelease: null,
    schema: 1, name: "Pinned source fixture", kind: "python", createdAt: "2026-12-19T00:00:00Z",
    state: "stopped", port: 19400, metrics: null,
  }} /></MemoryRouter>)
  await screen.findByText(/Staged source could not be verified/)
  expect(screen.queryByLabelText("Staged source")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Retry staged-source read" }))
  const source = await screen.findByLabelText("Staged source")
  expect(source.textContent).toContain("fixture/source")
  expect(source.textContent).toContain(commit)
  expect(source.textContent).toContain("services/python")
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([route, route])
  expect(screen.queryByRole("button", { name: "Save configuration & continue" })).toBeNull()
})

it("shows Python Source as local-only on protected entry without loading account review", async () => {
  const id = "python-" + "e".repeat(32)
  const status = { state: "configured", entry: "remote", username: "fixture", authenticated: true, localControl: false, loginRequired: true } as const
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    expect(url).toBe("/api/v1/python-projects/")
    expect(options?.method ?? "GET").toBe("GET")
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [{
      schema: 1, id, name: "Protected Python fixture", kind: "python", createdAt: "2026-12-10T00:00:00Z",
      state: "not-provisioned", port: null, candidateRelease: null, activeRelease: null, lastGoodRelease: null, previousGoodRelease: null,
    }] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<SourcePanelAuthContext.Provider value={{ status, refresh: async () => status }}>
    <MemoryRouter initialEntries={[{ pathname: "/projects", search: "?runtime=python&project=" + id + "&tab=source",
      state: { repository: "fixture/python", commit: "a".repeat(40), directory: "" } }]}><ProjectsPage /></MemoryRouter>
  </SourcePanelAuthContext.Provider>)
  const boundary = await screen.findByText("Available only on the local network.")
  expect(boundary.getAttribute("role")).toBe("status")
  expect(screen.queryByRole("button", { name: "Manage GitHub connection" })).toBeNull()
  expect(screen.queryByRole("button", { name: "Save configuration & continue" })).toBeNull()
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual(["/api/v1/python-projects/"])
})
