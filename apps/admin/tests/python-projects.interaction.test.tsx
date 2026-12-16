import * as React from "react"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, useNavigate } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title }: { children: React.ReactNode; title?: string }) =>
    <main><h1>{title}</h1>{children}</main>,
}))

import ProjectsPage from "@/app/projects/page"

afterEach(() => vi.unstubAllGlobals())

function CatalogNavigation() {
  const navigate = useNavigate()
  return <button onClick={() => navigate("/projects?runtime=python")}>Open catalog</button>
}

it("creates Python projects through their own API and confirms the catalog before success", async () => {
  const id = "python-" + "a".repeat(32)
  const identity = { schema: 1, id, name: "Python fixture", kind: "python", createdAt: "2026-12-10T00:00:00Z", candidateRelease: null }
  let created = false
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === "/api/v1/termux-admin?mode=github-account") return { ok: true, json: async () => ({ configured: false, login: null }) }
    expect(url).toBe("/api/v1/python-projects/")
    if (options?.method === "POST") {
      expect(options.headers).toMatchObject({ "X-PocketHost-Intent": "owned-python-project" })
      expect(JSON.parse(String(options.body))).toEqual({ name: identity.name })
      created = true
      return { ok: true, status: 201, json: async () => ({ project: identity }) }
    }
    return { ok: true, status: 200, json: async () => ({
      accessMode: "trusted-lan",
      projects: created ? [{ ...identity, state: "not-provisioned", port: null,
        activeRelease: null, lastGoodRelease: null, previousGoodRelease: null }] : [],
    }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects/new?runtime=python"]}><ProjectsPage /><CatalogNavigation /></MemoryRouter>)
  fireEvent.change(screen.getByRole("textbox", { name: "Project name" }), { target: { value: identity.name } })
  await waitFor(() => expect((screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(screen.getByRole("button", { name: "Create project" }))
  await screen.findByRole("heading", { name: identity.name })
  expect(screen.getByRole("heading", { level: 1, name: "Application details" })).toBeTruthy()
  expect(screen.getByRole("tab", { name: "Source" }).getAttribute("aria-selected")).toBe("true")
  await screen.findByText("GitHub not connected")
  expect(screen.queryByRole("button", { name: "Applications" })).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Open catalog" }))
  const row = screen.getByRole("button", { name: identity.name })
  expect(row.hasAttribute("data-hosting-project-row")).toBe(true)
  expect(screen.getByRole("button", { name: "Add application" })).toBeTruthy()
  expect(screen.queryByRole("tab", { name: "Overview" })).toBeNull()
  fireEvent.click(row)
  expect(screen.getByRole("heading", { name: identity.name })).toBeTruthy()
  expect(screen.getByRole("tab", { name: "Source" }).getAttribute("aria-selected")).toBe("true")
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
  expect(screen.queryByText("Node.js applications")).toBeNull()
})

it("shows disabled Python hosting without sending writes or loading Node hosting", async () => {
  const fetcher = vi.fn(async () => ({ ok: false, status: 404 }))
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects/new?runtime=python"]}><ProjectsPage /></MemoryRouter>)
  const alert = await screen.findByRole("alert")
  expect(alert.closest('[data-slot="card"]')).toBeTruthy()
  expect((screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(true)
  expect(fetcher).toHaveBeenCalledTimes(1)
})

it("reviews pinned Python source without staging or running it", async () => {
  const id = "python-" + "c".repeat(32)
  const selection = { repository: "fixture/python", commit: "a".repeat(40), directory: "" }
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === "/api/v1/python-projects/github/preview") {
      expect(options?.method).toBe("POST")
      expect(JSON.parse(String(options?.body))).toEqual(selection)
      return { ok: true, status: 200, json: async () => ({ preview: {
        ...selection, paths: ["server.py", "requirements.txt"], bytes: 42, frontendBuild: null,
        plan: { entrypoints: ["server.py"], entrypoint: "server.py", requirementsFiles: ["requirements.txt"],
          requirementsFile: "requirements.txt", frontend: null, issues: [] },
      } }) }
    }
    expect(url).toBe("/api/v1/python-projects/")
    return { ok: true, status: 200, json: async () => ({ accessMode: "trusted-lan", projects: [{
      schema: 1, id, name: "Python fixture", kind: "python", createdAt: "2026-12-10T00:00:00Z",
      candidateRelease: null, state: "not-provisioned", port: null,
      activeRelease: null, lastGoodRelease: null, previousGoodRelease: null,
    }] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={[{ pathname: "/projects", search: "?runtime=python&project=" + id,
    state: selection }]}><ProjectsPage /></MemoryRouter>)
  await screen.findByText("server.py")
  expect(screen.getByText("requirements.txt")).toBeTruthy()
  expect(screen.getByRole("button", { name: "Save configuration & continue" })).toBeTruthy()
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
})

it.each([false, true])("stages reviewed Python settings and confirms pinned candidate without starting (frontend=%s)", async frontend => {
  const id = "python-" + "d".repeat(32)
  const release = "r-" + "b".repeat(32)
  const selection = { repository: "fixture/python", commit: "a".repeat(40), directory: "" }
  let staged = false
  const identity = () => ({ schema: 1, id, name: "Python fixture", kind: "python",
    createdAt: "2026-12-10T00:00:00Z", candidateRelease: staged ? release : null })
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
    if (url.endsWith("/releases/" + release)) return { ok: true, json: async () => ({ release: {
      ...selection, id: release, preparation: "not-prepared", files: ["server.py"], profile: "debian12-arm64",
      initializationReviewed: false, guestPackages: [],
      source: { entrypoint: "server.py", requirementsFile: null, frontendDirectory: null },
    } }) }
    if (url.endsWith("/releases")) return { ok: true, json: async () => ({ project: {
      ...identity(), state: "not-provisioned", port: null, activeRelease: null, lastGoodRelease: null, previousGoodRelease: null,
    }, releases: [release] }) }
    expect(url).toBe("/api/v1/python-projects/")
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [{
      ...identity(), state: "not-provisioned", port: null, activeRelease: null, lastGoodRelease: null, previousGoodRelease: null,
    }] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={[{ pathname: "/projects", search: "?runtime=python&project=" + id,
    state: selection }]}><ProjectsPage /></MemoryRouter>)
  const save = await screen.findByRole("button", { name: "Save configuration & continue" })
  if (frontend) {
    expect((screen.getByRole("textbox", { name: "Host variable" }) as HTMLInputElement).value).toBe("APP_HOST")
    expect((screen.getByRole("textbox", { name: "Frontend build commands (command=package, one per line)" }) as HTMLTextAreaElement).value).toBe("tsc=typescript\nvite=vite")
    expect(fetcher.mock.calls.filter(([url, options]) => url.endsWith("/stage") && options?.method === "POST")).toHaveLength(0)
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
})

it("prepares, provisions, starts and stops only the selected Python release", async () => {
  const id = "python-" + "e".repeat(32)
  const release = "r-" + "b".repeat(32)
  const prior = "r-" + "c".repeat(32)
  let preparation = "not-prepared"
  let state = "not-provisioned"
  let pendingReads = 0
  const current = () => ({ schema: 1, id, name: "Deploy fixture", kind: "python",
    createdAt: "2026-12-10T00:00:00Z", candidateRelease: release, state,
    port: state === "not-provisioned" ? null : 19400,
    activeRelease: state === "not-provisioned" ? null : release,
    lastGoodRelease: state === "running" ? release : null, previousGoodRelease: null,
    metrics: state === "running" ? { pid: 124, startTicks: "101", memoryBytes: 32 * 1024 * 1024, uptimeSeconds: 42 } : null })
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url.endsWith("/traffic?range=24h")) return { ok: true, json: async () => ({ projectId: id, state: "missing" }) }
    if (url.endsWith("/logs")) return { ok: true, json: async () => ({ logs: {
      projectId: id, activeRelease: release, lines: ["Fixture log output"],
    } }) }
    if (url.endsWith("/health")) return { ok: true, json: async () => ({ health: {
      projectId: id, release, port: 19400, ready: true, lanPort: 19400,
    } }) }
    if (url.endsWith("/releases")) return { ok: true, json: async () => ({ project: current(), releases: [release, prior] }) }
    if (url.endsWith("/releases/" + prior)) return { ok: true, json: async () => ({ release: {
      repository: "fixture/previous", commit: "c".repeat(40), directory: "", id: prior, preparation: "prepared",
      profile: "debian12-arm64", guestPackages: [], initializationReviewed: false,
      source: { entrypoint: "prior.py", requirementsFile: null, frontendDirectory: null },
    } }) }
    if (url.endsWith("/releases/" + release)) return { ok: true, json: async () => ({ release: {
      repository: "fixture/python", commit: "a".repeat(40), directory: "", id: release, preparation,
      profile: "debian12-arm64", guestPackages: [], initializationReviewed: false,
      data: { layout: "environment", bindings: [{ environment: "DATA_DIR", path: "data", format: "path" }] },
      source: { entrypoint: "server.py", requirementsFile: null, frontendDirectory: null },
    } }) }
    if (options?.method === "POST") {
      const action = url.split("/").pop()
      const body = JSON.parse(String(options.body))
      expect(body.approved).toBe(true)
      if (action === "prepare") { expect(body.release).toBe(release); preparation = "prepared" }
      else if (action === "provision") { expect(body.release).toBe(release); expect(body.directories).toEqual(["uploads"]); state = "unknown" }
      else if (action === "start") { expect(body.expectedRelease).toBe(release); state = "running" }
      else if (action === "stop") { expect(body.expectedRelease).toBe(release); state = "stopped" }
      else throw Error("Unexpected action")
      return { ok: true, json: async () => ({ project: current() }) }
    }
    expect(url).toBe("/api/v1/python-projects/")
    if (state === "unknown" && ++pendingReads === 2) state = "stopped"
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [current()] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=deployment"]}><ProjectsPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole("button", { name: "Inspect " + prior }))
  expect(await screen.findByText("fixture/previous · " + "c".repeat(40))).toBeTruthy()
  const deploy = await screen.findByRole("button", { name: "Deploy & start" })
  const directories = screen.getByRole("textbox", { name: "Data directories (optional, one per line)" }) as HTMLTextAreaElement
  expect(directories.value).toBe("data")
  fireEvent.change(directories, { target: { value: "uploads" } })
  fireEvent.click(deploy)
  // Header readiness is independent of route settlement. Require both the
  // verified HTTP result and automatic navigation to the Overview.
  await screen.findByText("HTTP readiness: Ready")
  expect(pendingReads).toBe(2)
  await waitFor(() => expect(screen.getByRole("tab", { name: "Overview" }).getAttribute("aria-selected")).toBe("true"))
  expect((screen.getByRole("button", { name: "Open application" }) as HTMLButtonElement).disabled).toBe(false)
  expect(screen.getByText("PID 124")).toBeTruthy()
  expect(screen.getByText("Foreground session leader (not total guest or application memory)")).toBeTruthy()
  expect(screen.getAllByRole("button", { name: "Stop", exact: true })).toHaveLength(1)
  expect(screen.getByRole("button", { name: "Restart" })).toBeTruthy()
  fireEvent.click(screen.getByRole("tab", { name: "Deployments" }))
  expect(fetcher.mock.calls.filter(([url]) => url.endsWith("/logs"))).toHaveLength(0)
  fireEvent.click(screen.getByRole("tab", { name: "Logs" }))
  expect((await screen.findByLabelText("Python runit logs")).textContent).toBe("Fixture log output")
  expect(fetcher.mock.calls.filter(([url]) => url.endsWith("/logs"))).toHaveLength(1)
  fireEvent.click(screen.getByRole("tab", { name: "Traffic" }))
  await screen.findByText(/Open the application using its LAN link/)
  fireEvent.click(await screen.findByRole("button", { name: "Stop", exact: true }))
  await waitFor(() => expect(screen.queryByRole("button", { name: "Start", exact: true })).toBeTruthy())
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST").map(([url]) => url.split("/").pop())).toEqual([
    "prepare", "provision", "start", "stop",
  ])
})

it("captures, verifies and stages only detached Python data snapshots", async () => {
  const id = "python-" + "f".repeat(32)
  const release = "r-" + "b".repeat(32)
  const snapshot = "snapshot-" + "c".repeat(32)
  const metadata = { snapshot, projectId: id, release, createdAt: "2026-12-10T00:00:00Z",
    files: 2, bytes: 42, databaseConsistency: "not-checked" }
  let captured = false
  let fullCaptured = false
  const fullSnapshot = "a".repeat(64)
  const fullRoot = "/api/v1/python-projects/" + id + "/project-backups"
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === "/api/v1/python-projects/") return { ok: true, json: async () => ({
      accessMode: "trusted-lan", projects: [{ schema: 1, id, name: "Backup fixture", kind: "python",
        createdAt: metadata.createdAt, candidateRelease: release, state: "stopped", port: 19400,
        activeRelease: release, lastGoodRelease: release, previousGoodRelease: null }],
    }) }
    if (url === fullRoot) {
      if (options?.method === "POST") {
        expect(JSON.parse(String(options.body))).toEqual({ approved: true, archived: false })
        fullCaptured = true
        return { ok: true, json: async () => ({ snapshot: fullSnapshot, projectId: id, scope: "full-project", bytes: 42 }) }
      }
      return { ok: true, json: async () => ({ enabled: true, snapshots: fullCaptured ? [{
        snapshot: fullSnapshot, projectId: id, time: metadata.createdAt, scope: "full-project", logicalBytes: 42,
      }] : [] }) }
    }
    const root = "/api/v1/python-projects/" + id + "/snapshots"
    if (url === root && options?.method !== "POST") return { ok: true, json: async () => ({
      snapshots: captured ? [{ ...metadata, integrity: "not-checked" }] : [],
    }) }
    const body = JSON.parse(String(options?.body))
    if (url === root) {
      expect(body).toEqual({ expectedRelease: release, approved: true })
      captured = true
    } else if (url === root + "/" + snapshot + "/verify") expect(body).toEqual({})
    else if (url === root + "/" + snapshot + "/stage") {
      expect(body).toEqual({ approved: true })
      return { ok: true, json: async () => ({ snapshot: {
        ...metadata, integrity: "byte-verified", staging: "restore-" + "d".repeat(32), restoredLive: false,
      } }) }
    } else throw Error("Unexpected backup request")
    return { ok: true, json: async () => ({ snapshot: { ...metadata, integrity: "byte-verified" } }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=backups"]}><ProjectsPage /></MemoryRouter>)
  const fullCreate = await screen.findByRole("button", { name: "Create backup" })
  await waitFor(() => expect((fullCreate as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(fullCreate)
  await screen.findByText(fullSnapshot.slice(0, 12))
  expect(screen.getByRole("heading", { name: "Legacy data snapshots" })).toBeTruthy()
  const create = await screen.findByRole("button", { name: "Create data snapshot" })
  await waitFor(() => expect((create as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(create)
  const verify = await screen.findByRole("button", { name: "Verify bytes" })
  fireEvent.click(verify)
  await waitFor(() => expect((screen.getByRole("button", { name: "Stage restore copy" }) as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(screen.getByRole("button", { name: "Stage restore copy" }))
  await screen.findByText(/Detached restore copy verified:/)
  expect(screen.getByText(/Database consistency: not checked/)).toBeTruthy()
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST").map(([url]) => url)).toEqual([
    fullRoot,
    "/api/v1/python-projects/" + id + "/snapshots",
    "/api/v1/python-projects/" + id + "/snapshots/" + snapshot + "/verify",
    "/api/v1/python-projects/" + id + "/snapshots/" + snapshot + "/stage",
  ])
})

it.each([null, "r-" + "a".repeat(32)])("archives the confirmed draft or source project (%s)", async candidateRelease => {
  const id = "python-" + "7".repeat(32)
  const identity = { schema: 1, id, name: "Archive fixture", kind: "python", createdAt: "2026-12-10T00:00:00Z",
    candidateRelease, state: "not-provisioned", port: null, activeRelease: null, lastGoodRelease: null, previousGoodRelease: null }
  let archived = false
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      expect(url).toBe("/api/v1/python-projects/" + id + "/archive")
      expect(JSON.parse(String(options.body))).toEqual({ expectedName: identity.name, expectedCreatedAt: identity.createdAt, expectedCandidate: candidateRelease, approved: true })
      archived = true
      return { ok: true, json: async () => ({ archived: id }) }
    }
    expect(url).toBe("/api/v1/python-projects/")
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: archived ? [] : [identity] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=settings"]}><ProjectsPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole("button", { name: "Archive project" }))
  expect(archived).toBe(false)
  fireEvent.click(await screen.findByRole("button", { name: "Archive", exact: true }))
  await screen.findByText("No Python applications.")
  expect(archived).toBe(true)
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
})

it("automatically loads the configured GitHub inventory only when opening a Python draft", async () => {
  const id = "python-" + "8".repeat(32)
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === "/api/v1/termux-admin?mode=github-account")
      return { ok: true, json: async () => ({ configured: true, login: "fixture" }) }
    if (url === "/api/v1/termux-admin") {
      expect(JSON.parse(String(options?.body))).toEqual({ action: "github-account", name: "inspect" })
      return { ok: true, json: async () => ({ configured: true, login: "fixture",
        repositories: [{ name: "fixture/python", private: true }], complete: true }) }
    }
    expect(url).toBe("/api/v1/python-projects/")
    expect(options?.method).not.toBe("POST")
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [{
      schema: 1, id, name: "Draft fixture", kind: "python", createdAt: "2026-12-10T00:00:00Z",
      candidateRelease: null, state: "not-provisioned", port: null,
      activeRelease: null, lastGoodRelease: null, previousGoodRelease: null,
    }] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python"]}><ProjectsPage /></MemoryRouter>)
  const row = await screen.findByRole("button", { name: "Draft fixture" })
  expect(screen.getByText("Draft")).toBeTruthy()
  expect(fetcher).toHaveBeenCalledTimes(1)
  fireEvent.click(row)
  await screen.findByText("1 accessible repositories")
  expect(screen.getByRole("tab", { name: "Source" }).getAttribute("aria-selected")).toBe("true")
  expect(fetcher.mock.calls.filter(([url]) => url === "/api/v1/termux-admin")).toHaveLength(1)
  expect(fetcher.mock.calls.filter(([url, options]) => url.startsWith("/api/v1/python-projects") && options?.method === "POST")).toHaveLength(0)
})

it("stops first deployment at a failed provision and does not issue a start or retry", async () => {
  const id = "python-" + "9".repeat(32)
  const release = "r-" + "d".repeat(32)
  const row = { schema: 1, id, name: "Failed deployment", kind: "python",
    createdAt: "2026-12-10T00:00:00Z", candidateRelease: release, state: "not-provisioned",
    port: null, activeRelease: null, lastGoodRelease: null, previousGoodRelease: null }
  let prepared = false
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      if (url.endsWith("/prepare")) {
        prepared = true
        return { ok: true, json: async () => ({ project: row }) }
      }
      expect(url).toBe("/api/v1/python-projects/" + id + "/provision")
      return { ok: false, status: 409 }
    }
    if (url.endsWith("/releases/" + release)) return { ok: true, json: async () => ({ release: {
      repository: "fixture/python", commit: "a".repeat(40), directory: "", id: release,
      preparation: prepared ? "prepared" : "not-prepared", profile: "debian12-arm64", guestPackages: [],
      initializationReviewed: false, source: { entrypoint: "server.py", requirementsFile: null, frontendDirectory: null },
    } }) }
    if (url.endsWith("/releases")) return { ok: true, json: async () => ({ project: row, releases: [release] }) }
    expect(url).toBe("/api/v1/python-projects/")
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [row] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id]}><ProjectsPage /></MemoryRouter>)
  const button = await screen.findByRole("button", { name: "Deploy & start" })
  fireEvent.click(button)
  await screen.findByText("Operation could not be confirmed. Refresh and inspect the host before retrying.")
  expect((button as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByRole("tab", { name: "Deployments" }).getAttribute("aria-selected")).toBe("true")
  fireEvent.click(screen.getByRole("tab", { name: "Overview" }))
  fireEvent.click(screen.getByRole("tab", { name: "Deployments" }))
  expect((await screen.findByRole("button", { name: "Deploy & start" }) as HTMLButtonElement).disabled).toBe(true)
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST").map(([url]) => url.split("/").pop())).toEqual(["prepare", "provision"])
  expect(screen.queryByRole("button", { name: "Open application" })).toBeNull()
})

it("does not navigate back to an application after the user leaves an in-flight creation", async () => {
  const id = "python-" + "0".repeat(32)
  const identity = { schema: 1, id, name: "Deferred draft", kind: "python",
    createdAt: "2026-12-10T00:00:00Z", candidateRelease: null }
  let created = false
  let finish!: () => void
  const gate = new Promise<void>(resolve => { finish = resolve })
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    expect(url).toBe("/api/v1/python-projects/")
    if (options?.method === "POST") {
      await gate
      created = true
      return { ok: true, json: async () => ({ project: identity }) }
    }
    return { ok: true, json: async () => ({ accessMode: "trusted-lan",
      projects: created ? [{ ...identity, state: "not-provisioned", port: null,
        activeRelease: null, lastGoodRelease: null, previousGoodRelease: null }] : [] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects/new?runtime=python"]}><ProjectsPage /><CatalogNavigation /></MemoryRouter>)
  fireEvent.change(screen.getByRole("textbox", { name: "Project name" }), { target: { value: identity.name } })
  const create = screen.getByRole("button", { name: "Create project" })
  await waitFor(() => expect((create as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(create)
  await waitFor(() => expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1))
  fireEvent.click(screen.getByRole("button", { name: "Open catalog" }))
  finish()
  await screen.findByRole("button", { name: identity.name })
  expect(screen.queryByRole("tab", { name: "Source" })).toBeNull()
  expect(screen.getByText("Draft")).toBeTruthy()
})

it("does not read runtime logs for an unprovisioned draft", async () => {
  const id = "python-" + "1".repeat(32)
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    expect(url).toBe("/api/v1/python-projects/")
    expect(options?.method).not.toBe("POST")
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [{
      schema: 1, id, name: "Logs draft", kind: "python", createdAt: "2026-12-10T00:00:00Z",
      candidateRelease: null, state: "not-provisioned", port: null,
      activeRelease: null, lastGoodRelease: null, previousGoodRelease: null,
    }] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=logs"]}><ProjectsPage /></MemoryRouter>)
  await screen.findByText("Deploy the application to view runtime logs.")
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(screen.queryByLabelText("Python runit logs")).toBeNull()
})

it("rejects a log receipt for a different release without displaying its content", async () => {
  const id = "python-" + "2".repeat(32)
  const release = "r-" + "a".repeat(32)
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    expect(options?.method).not.toBe("POST")
    if (url.endsWith("/logs")) return { ok: true, json: async () => ({ logs: {
      projectId: id, activeRelease: "r-" + "b".repeat(32), lines: ["Other release log"],
    } }) }
    expect(url).toBe("/api/v1/python-projects/")
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [{
      schema: 1, id, name: "Logs fixture", kind: "python", createdAt: "2026-12-10T00:00:00Z",
      candidateRelease: release, state: "stopped", port: 19400,
      activeRelease: release, lastGoodRelease: release, previousGoodRelease: null,
    }] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=logs"]}><ProjectsPage /></MemoryRouter>)
  await screen.findByText("Log read could not be verified. Refresh to try again.")
  expect(screen.queryByText("Other release log")).toBeNull()
  expect(screen.queryByLabelText("Python runit logs")).toBeNull()
  expect(fetcher.mock.calls.filter(([url]) => url.endsWith("/logs"))).toHaveLength(1)
})

it.each(["running", "unknown", "stopped"] as const)("only archives an exact stopped provisioned Python project (%s)", async state => {
  const id = "python-" + "9".repeat(32)
  const release = "r-" + "a".repeat(32)
  const identity = { schema: 1, id, name: "Deployed fixture", kind: "python", createdAt: "2026-12-10T00:00:00Z",
    candidateRelease: release, state, port: 19400, activeRelease: release, lastGoodRelease: release, previousGoodRelease: null }
  let archived = false
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      expect(url).toBe("/api/v1/python-projects/" + id + "/archive")
      expect(JSON.parse(String(options.body))).toEqual({ expectedName: identity.name, expectedCreatedAt: identity.createdAt,
        expectedCandidate: release, expectedActiveRelease: release, approved: true })
      archived = true
      return { ok: true, json: async () => ({ archived: id }) }
    }
    expect(url).toBe("/api/v1/python-projects/")
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: archived ? [] : [identity] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=settings"]}><ProjectsPage /></MemoryRouter>)
  const button = await screen.findByRole("button", { name: "Archive project" })
  if (state !== "stopped") {
    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(archived).toBe(false)
    return
  }
  fireEvent.click(button)
  expect(archived).toBe(false)
  fireEvent.click(await screen.findByRole("button", { name: "Archive", exact: true }))
  await screen.findByText("No Python applications.")
  expect(archived).toBe(true)
})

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
  const check = await screen.findByRole("button", { name: "Check GitHub updates" })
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


it.each([200, 409])("handles reviewed Python draft deletion from Settings (HTTP %s)", async status => {
  const id = "python-" + "7".repeat(32)
  const name = "FR04D QA Python"
  const identity = { schema: 1, id, name, kind: "python", createdAt: "2026-12-10T00:00:00Z",
    candidateRelease: null, state: "not-provisioned", port: null, activeRelease: null, lastGoodRelease: null, previousGoodRelease: null }
  const root = "/api/v1/python-projects/"
  const revision = "a".repeat(64)
  let deleted = false
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === root + id + "/project-deletion-review") return { ok: true, json: async () => ({
      id, kind: "python", name, layout: "draft", revision, scopes: [{ scope: "project", entries: 4, bytes: 148 }],
      entries: 4, bytes: 148, state: "reviewed-retained",
    }) }
    if (options?.method === "DELETE") {
      expect(url).toBe(root + id + "/delete-project")
      expect(options.headers).toMatchObject({ "Content-Type": "application/json", "X-PocketHost-Intent": "owned-python-project" })
      expect(JSON.parse(String(options.body))).toEqual({ approved: true, name, expectedRevision: revision })
      deleted = status === 200
      return { ok: deleted, status, json: async () => deleted ? { deleted: id, revision } : { error: "archive-operation-refused" } }
    }
    expect(url).toBe(root)
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: deleted ? [] : [identity] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=settings"]}><ProjectsPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole("button", { name: "Delete permanently" }))
  const input = await screen.findByRole("textbox", { name: 'Type "FR04D QA Python" to confirm' })
  fireEvent.change(input, { target: { value: name } })
  const dialog = await screen.findByRole("dialog")
  const confirm = Array.from(dialog.querySelectorAll("button")).find(button => button.textContent === "Delete permanently")!
  fireEvent.click(confirm)
  if (status === 200) await screen.findByText("No Python applications.")
  else {
    await screen.findByText("Server refused the reviewed deletion. (HTTP 409) Refresh the catalog before continuing.")
    expect(screen.queryByText("Stop and verify the project before continuing.")).toBeNull()
    expect(screen.getByRole("heading", { name })).toBeTruthy()
  }
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "DELETE")).toHaveLength(1)
})
