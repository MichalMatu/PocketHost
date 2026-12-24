import * as React from "react"
import { fireEvent, render, screen, waitFor, act } from "@testing-library/react"
import { MemoryRouter, useLocation } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title, onRefresh }: { children: React.ReactNode; title?: string; onRefresh?: () => void }) =>
    <main><h1>{title}</h1>{onRefresh && <button onClick={onRefresh}>Refresh</button>}{children}</main>,
}))

import ProjectsPage from "@/app/projects/page"
import { CatalogNavigation } from "./helpers/python-catalog-navigation"

afterEach(() => vi.unstubAllGlobals())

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
  expect(screen.getByText(/^Create a draft, then review its source[.] Nothing starts yet[.]$/)).toBeTruthy()
  fireEvent.change(screen.getByRole("textbox", { name: "Project name" }), { target: { value: identity.name } })
  await waitFor(() => expect((screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(screen.getByRole("button", { name: "Create project" }))
  await screen.findByRole("heading", { name: identity.name })
  expect(screen.getByRole("heading", { level: 1, name: "Application details" })).toBeTruthy()
  expect(screen.getByRole("tab", { name: "Source" }).getAttribute("aria-selected")).toBe("true")
  await screen.findByText("GitHub not connected")
  expect(screen.queryByRole("button", { name: "Applications" })).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Open catalog" }))
  const row = screen.getByRole("link", { name: identity.name })
  expect(row.getAttribute("href")).toBe("/projects?runtime=python&project=" + identity.id + "&tab=source")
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

it("prepares, provisions, starts and stops only the selected Python release", async () => {
  const id = "python-" + "e".repeat(32)
  const release = "r-" + "b".repeat(32)
  const prior = "r-" + "c".repeat(32)
  let preparation = "not-prepared"
  let state = "not-provisioned"
  let pendingReads = 0
  let releasePreparation: () => void = () => {}
  const preparationGate = new Promise<void>(resolve => { releasePreparation = resolve })
  let releaseProvision: () => void = () => {}
  let releaseStart: () => void = () => {}
  const provisionGate = new Promise<void>(resolve => { releaseProvision = resolve })
  const startGate = new Promise<void>(resolve => { releaseStart = resolve })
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
      if (action === "prepare") { expect(body.release).toBe(release); await preparationGate; preparation = "prepared" }
      else if (action === "provision") { expect(body.release).toBe(release); expect(body.directories).toEqual(["uploads"]); await provisionGate; state = "unknown" }
      else if (action === "start") { expect(body.expectedRelease).toBe(release); await startGate; state = "running" }
      else if (action === "stop") { expect(body.expectedRelease).toBe(release); state = "stopped" }
      else throw Error("Unexpected action")
      return { ok: true, json: async () => ({ project: current() }) }
    }
    expect(url).toBe("/api/v1/python-projects/")
    if (state === "unknown" && ++pendingReads === 2) state = "stopped"
    return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [current()] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  function RouteWitness() {
    const location = useLocation()
    return <output data-testid="python-route">{location.pathname + location.search}</output>
  }
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=deployment"]}><ProjectsPage /><RouteWitness /></MemoryRouter>)
  fireEvent.click(await screen.findByRole("button", { name: "Inspect " + prior }))
  expect(await screen.findByText("fixture/previous · " + "c".repeat(40))).toBeTruthy()
  const deploy = await screen.findByRole("button", { name: "Deploy & start" })
  const directories = screen.getByRole("textbox", { name: "Data directories (optional, one per line)" }) as HTMLTextAreaElement
  expect(directories.value).toBe("data")
  fireEvent.change(directories, { target: { value: "uploads" } })
  fireEvent.click(deploy)
  expect(await screen.findByRole("region", { name: "Deployment progress" })).toBeTruthy()
  expect(screen.getByText("1. Preparing dependencies and build · In progress")).toBeTruthy()
  expect(screen.getByText("2. Provisioning application · Waiting")).toBeTruthy()
  expect(screen.getByText("1. Preparing dependencies and build · In progress").compareDocumentPosition(directories) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  releasePreparation()
  await screen.findByText("2. Provisioning application · In progress")
  expect(screen.getByText("1. Preparing dependencies and build · Done")).toBeTruthy()
  releaseProvision()
  await screen.findByText("3. Starting application · In progress")
  expect(screen.getByText("2. Provisioning application · Done")).toBeTruthy()
  // Resolve the externally controlled mutation inside React act, including router transitions.
  await act(async () => { releaseStart() })
  // Header readiness is independent of route settlement. Require both the
  // verified HTTP result and automatic navigation to the Overview.
  await screen.findByText("HTTP readiness: Ready")
  expect(pendingReads).toBe(2)
  await waitFor(() => {
    expect(screen.getByTestId("python-route").textContent).toBe("/projects?runtime=python&project=" + id + "&tab=overview")
    expect(screen.getByRole("tab", { name: "Overview" }).getAttribute("aria-selected")).toBe("true")
  })
  expect((screen.getByRole("button", { name: "Open application" }) as HTMLButtonElement).disabled).toBe(false)
  expect(screen.getByText("PID 124")).toBeTruthy()
  expect(screen.getByText("Foreground session leader (not total guest or application memory)")).toBeTruthy()
  expect(screen.getAllByRole("button", { name: "Stop", exact: true })).toHaveLength(1)
  expect(screen.getByRole("button", { name: "Restart" })).toBeTruthy()
  fireEvent.click(screen.getByRole("tab", { name: "Deployments" }))
  expect(screen.getByText("Active release", { exact: true })).toBeTruthy()
  expect(screen.queryByText("Candidate", { exact: true })).toBeNull()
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

it("rechecks Python HTTP without refreshing the catalog or restarting the application", async () => {
  const id = "python-" + "f".repeat(32)
  const release = "r-" + "e".repeat(32)
  const project = { schema: 1, id, name: "HTTP retry fixture", kind: "python",
    createdAt: "2026-12-10T00:00:00Z", candidateRelease: release, state: "running",
    port: 19400, activeRelease: release, lastGoodRelease: release, previousGoodRelease: null }
  let reads = 0
  let releaseProbe: () => void = () => {}
  const probeGate = new Promise<void>(resolve => { releaseProbe = resolve })
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    expect(options?.method ?? "GET").toBe("GET")
    if (url === "/api/v1/python-projects/") return { ok: true, json: async () => ({
      accessMode: "trusted-lan", projects: [project],
    }) }
    expect(url).toBe("/api/v1/python-projects/" + id + "/health")
    if (++reads === 1) return { ok: false, status: 503 }
    await probeGate
    return { ok: true, json: async () => ({ health: {
      projectId: id, release, port: 19400, ready: true, lanPort: 19400,
    } }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id]}><ProjectsPage /></MemoryRouter>)
  await screen.findByText("HTTP readiness: Check failed")
  const open = screen.getByRole<HTMLButtonElement>("button", { name: "Open application" })
  const verify = screen.getByRole<HTMLButtonElement>("button", { name: "Verify HTTP" })
  expect(open.disabled).toBe(true)
  expect(verify.disabled).toBe(false)
  fireEvent.click(verify)
  expect(screen.getByText("HTTP readiness: Checking…")).toBeTruthy()
  expect(verify.disabled).toBe(true)
  expect(open.disabled).toBe(true)
  fireEvent.click(verify)
  releaseProbe()
  await screen.findByText("HTTP readiness: Ready")
  expect(open.disabled).toBe(false)
  expect(verify.disabled).toBe(false)
  expect(reads).toBe(2)
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    "/api/v1/python-projects/", "/api/v1/python-projects/" + id + "/health", "/api/v1/python-projects/" + id + "/health",
  ])
})

it("keeps the Python HTTP check available after an unconfirmed restart without unlocking writes", async () => {
  const id = "python-" + "6".repeat(32)
  const release = "r-" + "b".repeat(32)
  const project = { schema: 1, id, name: "HTTP diagnosis fixture", kind: "python",
    createdAt: "2026-12-10T00:00:00Z", state: "running", port: 19400,
    activeRelease: release, candidateRelease: release, lastGoodRelease: release, previousGoodRelease: null }
  const api = "/api/v1/python-projects/"
  let checks = 0
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === api) return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [project] }) }
    if (url === api + id + "/restart" && options?.method === "POST") throw new Error("lost acknowledgement")
    if (url === api + id + "/health" && (options?.method ?? "GET") === "GET") {
      checks++
      return { ok: true, json: async () => ({ health: {
        projectId: id, release, port: 19400, ready: true, lanPort: 19400,
      } }) }
    }
    throw new Error("Unexpected request")
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id]}><ProjectsPage /></MemoryRouter>)
  await screen.findByText("HTTP readiness: Ready")
  fireEvent.click(screen.getByRole("button", { name: "Restart" }))
  await screen.findByText(/Operation could not be confirmed. Refresh and inspect the host/)
  const verify = screen.getByRole<HTMLButtonElement>("button", { name: "Verify HTTP" })
  await waitFor(() => expect(verify.disabled).toBe(false))
  const before = checks
  fireEvent.click(verify)
  await waitFor(() => expect(checks).toBe(before + 1))
  await screen.findByText("HTTP readiness: Ready")
  for (const name of ["Restart", "Stop", "Open application"]) {
    expect(screen.getByRole<HTMLButtonElement>("button", { name, exact: true }).disabled).toBe(true)
  }
  expect(screen.getByRole("button", { name: "Open Logs" })).toBeTruthy()
  expect(fetcher.mock.calls.filter(([url]) => url === api)).toHaveLength(1)
  fireEvent.click(screen.getByRole("button", { name: "Check application" }))
  await waitFor(() => expect(screen.queryByRole("button", { name: "Check application" })).toBeNull())
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Restart" }).disabled).toBe(false)
  expect(fetcher.mock.calls.filter(([url]) => url === api)).toHaveLength(2)
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST").map(([url]) => url)).toEqual([api + id + "/restart"])
})

it("opens only the existing Python release logs after an unconfirmed start", async () => {
  const id = "python-" + "7".repeat(32)
  const release = "r-" + "b".repeat(32)
  const project = { schema: 1, id, name: "Recovery fixture", kind: "python",
    createdAt: "2026-12-10T00:00:00Z", state: "stopped", port: 19400,
    activeRelease: release, candidateRelease: release, lastGoodRelease: release, previousGoodRelease: null, metrics: null }
  const api = "/api/v1/python-projects/"
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === api) return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [project] }) }
    if (url === api + id + "/start" && options?.method === "POST") throw new Error("lost acknowledgement")
    if (url === api + id + "/logs") return { ok: true, json: async () => ({ logs: {
      projectId: id, activeRelease: release, lines: ["Owned Python recovery fixture log"],
    } }) }
    return { ok: false, status: 404 }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=overview"]}><ProjectsPage /></MemoryRouter>)
  const start = await screen.findByRole("button", { name: "Start", exact: true }, { timeout: 5000 })
  fireEvent.click(start)
  const logs = await screen.findByRole("button", { name: "Open Logs" })
  expect((start as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(logs)
  await screen.findByText("Owned Python recovery fixture log")
  expect(screen.getByRole("tab", { name: "Logs" }).getAttribute("aria-selected")).toBe("true")
  expect(screen.queryByRole("button", { name: "Open Logs" })).toBeNull()
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST").map(([url]) => url)).toEqual([api + id + "/start"])
})

it("explains a verified publication refusal instead of claiming Python Stop is unconfirmed", async () => {
  const id = "python-" + "7".repeat(32)
  const release = "r-" + "e".repeat(32)
  const project = { schema: 1, id, name: "Synthetic refusal", kind: "python",
    createdAt: "2026-12-10T00:00:00Z", state: "running", port: 19400,
    activeRelease: release, candidateRelease: release, lastGoodRelease: release, previousGoodRelease: null }
  const api = "/api/v1/python-projects/"
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === api) return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: [project] }) }
    if (url === api + id + "/stop" && options?.method === "POST")
      return { ok: false, status: 409, json: async () => ({ error: "python-publication-blocks-runtime" }) }
    if (url === api + id + "/health")
      return { ok: true, json: async () => ({ health: { projectId: id, release, port: 19400, ready: true, lanPort: 19400 } }) }
    if (url === api + id + "/publication")
      return { ok: true, json: async () => ({ enabled: true, publication: { siteId: id, state: "stopped", url: null, reason: null } }) }
    throw new Error("Unexpected request")
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects?runtime=python&project=" + id]}><ProjectsPage /></MemoryRouter>)
  await screen.findByText("HTTP readiness: Ready")
  fireEvent.click(screen.getByRole("button", { name: "Stop" }))
  await screen.findByText(/Stop was blocked until public access is confirmed off/)
  expect(screen.queryByText(/Operation could not be confirmed/)).toBeNull()
  expect((screen.getByRole("button", { name: "Stop" }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole("button", { name: "Open Public access" }))
  await screen.findByText(/Quick Tunnel/)
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
})
