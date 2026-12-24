import * as React from "react"
import { afterEach, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom"
import { readProjectLogLines } from "@/lib/hosting-observability-client"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title, onRefresh, refreshDisabled }: { children: React.ReactNode; title?: string; onRefresh?: () => void; refreshDisabled?: boolean }) => <>
    {onRefresh && <header><button onClick={onRefresh} disabled={refreshDisabled}>Refresh</button></header>}
    <main>{title && <h1 className="sr-only">{title}</h1>}{children}</main>
  </>,
}))

import DeploymentsPage from "@/app/deployments/page"
import RuntimeLogsPage from "@/app/runtime-logs/page"

const id = "node-" + "a".repeat(32)
const release = "r-" + "b".repeat(32)
const staticSite = {
  id: "site-" + "c".repeat(32),
  name: "Example static",
  kind: "static-site",
  state: "stopped",
  port: 19080,
  activeRelease: release,
  previousRelease: null,
  canRollback: false,
  pid: null,
  startTicks: null,
  fileCount: 1,
  bytes: 320,
  releases: 1,
  memoryBytes: null,
  uptimeSeconds: null,
  healthy: null,
  history: [{ at: "2026-11-10T02:00:00Z", action: "publish", from: null, to: release }],
}
afterEach(() => vi.unstubAllGlobals())

const pythonId = "python-" + "d".repeat(32)
const pythonProject = {
  schema: 1, id: pythonId, name: "Example Python", kind: "python",
  state: "stopped", port: 19400, activeRelease: release, candidateRelease: release,
  lastGoodRelease: release, previousGoodRelease: null, createdAt: "2026-11-10T00:00:00Z",
}
type PythonLogFixture = {
  project?: Record<string, unknown>; accessMode?: "trusted-lan" | "protected"; observedRelease?: string
}
function setup(enabled: boolean, before?: () => Promise<void>, python: PythonLogFixture = {}) {
  const requests = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = String(input)
    expect(options?.method).toBeUndefined()
    await before?.()
    if (url === "/api/v1/sites")
      return { ok: true, status: 200, json: async () => ({ sites: [staticSite] }) }
    if (url === "/api/v1/sites/" + staticSite.id + "/logs")
      return { ok: true, status: 200, json: async () => ({
        logs: ["static published", "Authorization: Bearer sensitive"],
      }) }
    if (url === "/api/v1/python-projects/")
      return { ok: true, status: 200, json: async () => ({
        accessMode: python.accessMode ?? "trusted-lan", projects: [python.project ?? pythonProject],
      }) }
    if (url === "/api/v1/python-projects/" + pythonId + "/logs")
      return { ok: true, status: 200, json: async () => ({
        logs: { projectId: pythonId, activeRelease: python.observedRelease ?? release,
          lines: ["ERROR Python example", "Python started", "Authorization: Bearer private-python"] },
      }) }
    if (url === "/api/v1/node-projects")
      return enabled
        ? { ok: true, status: 200, json: async () => ({
            projects: [{ id, name: "Example Node", kind: "node" }],
          }) }
        : { ok: false, status: 404 }
    if (url === "/api/v1/node-projects/" + id + "/runtime")
      return { ok: true, status: 200, json: async () => ({ runtime: {
        state: "running", desired: "running", port: 19090,
        healthDecision: { action: "none", reason: "ready", nextEligibleAtMs: null },
        activeRelease: release, lastGoodRelease: release,
        previousGoodRelease: null,
        history: [{ at: "2026-11-10T01:00:00Z", action: "start", release }],
      } }) }
    if (url === "/api/v1/node-projects/" + id + "/logs")
      return { ok: true, status: 200, json: async () => ({
        logs: { lines: ["node started"] },
      }) }
    if (url === "/api/v1/node-projects/" + id + "/health")
      return { ok: true, status: 200, json: async () => ({
        health: { state: "running", ready: true, release },
      }) }
    return { ok: false, status: 404 }
  })
  vi.stubGlobal("fetch", requests)
  return requests
}

it("redirects the retired Deployments page without reading another inventory", async () => {
  const requests = vi.fn()
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter initialEntries={["/deployments"]}><Routes>
    <Route path="/deployments" element={<DeploymentsPage />} />
    <Route path="/sites" element={<h1>Static websites</h1>} />
  </Routes></MemoryRouter>)
  expect(await screen.findByRole("heading", { name: "Static websites" })).toBeTruthy()
  expect(requests).not.toHaveBeenCalled()
})

it("unknown project deep links never fall back to another project's logs", async () => {
  const requests = setup(true)
  const unknown = "node:node-" + "f".repeat(32)
  render(<MemoryRouter initialEntries={["/runtime-logs?project=" + unknown]}>
    <RuntimeLogsPage />
  </MemoryRouter>)
  await screen.findByText("Requested project is not in the verified owned inventory.")
  expect(screen.queryByLabelText("Project log lines")).toBeNull()
  expect(requests.mock.calls.some(([url]) => String(url).endsWith("/logs"))).toBe(false)
  expect(screen.getByRole("button", { name: "Example Node (Node.js)" })).toBeTruthy()
})

it("navigating to an unknown project hides previously visible owned logs", async () => {
  const requests = setup(true)
  function UnknownLink() {
    const navigate = useNavigate()
    return <button onClick={() => navigate("/runtime-logs?project=static:site-" + "f".repeat(32))}>
      Unknown project link
    </button>
  }
  render(<MemoryRouter initialEntries={["/runtime-logs?project=static:" + staticSite.id]}>
    <UnknownLink />
    <RuntimeLogsPage />
  </MemoryRouter>)
  await screen.findByText(/static published/)
  fireEvent.click(screen.getByRole("button", { name: "Unknown project link" }))
  await screen.findByText("Requested project is not in the verified owned inventory.")
  expect(screen.queryByLabelText("Project log lines")).toBeNull()
  expect(screen.queryByText(/static published/)).toBeNull()
  expect(requests.mock.calls.some(([url]) => String(url) ===
    "/api/v1/node-projects/" + id + "/logs")).toBe(false)
})

it("Runtime logs reads only selected owned project, redacts secrets, and can switch to Node", async () => {
  const requests = setup(true)
  render(<MemoryRouter><RuntimeLogsPage /></MemoryRouter>)
  await screen.findByText(/static published/)
  expect(screen.getByRole("heading", { level: 1, name: "Project logs" }).classList.contains("sr-only")).toBe(true)
  expect(screen.getAllByRole("button", { name: "Refresh", exact: true })).toHaveLength(1)
  expect(screen.getByRole("button", { name: "Refresh" }).closest("header")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Refresh logs" })).toBeNull()
  expect(screen.getByRole("link", { name: "Termux processes" }).getAttribute("href")).toBe("/termux/diagnostics/processes")
  expect(screen.getByRole("button", { name: "Example static (Static)" }).getAttribute("aria-pressed")).toBe("true")
  expect(screen.getByRole("link", { name: "Open this project" }).getAttribute("href"))
    .toBe("/sites/" + staticSite.id + "?tab=logs")
  expect(screen.getByText(/\[sensitive log line hidden\]/)).toBeTruthy()
  expect(screen.queryByText(/Bearer sensitive/)).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Example Node (Node.js)" }))
  await screen.findByText("node started")
  expect(requests.mock.calls.some(([input]) =>
    String(input) === "/api/v1/sites/" + staticSite.id + "/logs")).toBe(true)
  expect(requests.mock.calls.some(([input]) =>
    String(input) === "/api/v1/node-projects/" + id + "/logs")).toBe(true)
  expect(requests.mock.calls.some(([input]) =>
    String(input).startsWith("/api/v1/owned-site"))).toBe(false)
})

it("Project logs follows the URL when navigating back between owned targets", async () => {
  const requests = setup(true)
  function BackControl() {
    const navigate = useNavigate()
    return <button type="button" onClick={() => navigate(-1)}>Browser back</button>
  }
  render(<MemoryRouter initialEntries={["/runtime-logs?project=static:" + staticSite.id]}>
    <BackControl />
    <RuntimeLogsPage />
  </MemoryRouter>)
  await screen.findByText(/static published/)
  fireEvent.click(screen.getByRole("button", { name: "Example Node (Node.js)" }))
  await screen.findByText("node started")
  fireEvent.click(screen.getByRole("button", { name: "Browser back" }))
  await screen.findByText(/static published/)
  expect(requests.mock.calls.filter(([url]) => String(url) ===
    "/api/v1/sites/" + staticSite.id + "/logs")).toHaveLength(2)
})

it("Project logs rejects a mismatched Node selector before any request", async () => {
  const requests = vi.fn()
  vi.stubGlobal("fetch", requests)
  await expect(readProjectLogLines({
    key: "static:" + id, id, name: "Mismatched", kind: "node",
  })).rejects.toThrow("Invalid owned Node project identity")
  expect(requests).not.toHaveBeenCalled()
})

it("Node feature disabled never requests foreign service runtime or logs", async () => {
  const requests = setup(false)
  render(<MemoryRouter><RuntimeLogsPage /></MemoryRouter>)
  await screen.findByText(/Node Hosting is disabled\./)
  expect(requests.mock.calls.some((call) =>
    String(call[0]).startsWith("/api/v1/node-projects/"))).toBe(false)
})


it("disabled log sources show an honest empty state without demo placeholders", async () => {
  const requests = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url === "/api/v1/node-projects" || url === "/api/v1/sites" || url === "/api/v1/python-projects/")
      return { ok: false, status: 404 }
    throw new Error("Unexpected endpoint " + url)
  })
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter><RuntimeLogsPage /></MemoryRouter>)
  await screen.findByText("No owned projects have been created.")
  expect(screen.getByText("Static hosting is disabled.")).toBeTruthy()
  expect(screen.getByText("Node Hosting is disabled.")).toBeTruthy()
  expect(screen.getByRole("link", { name: "Termux processes" }).getAttribute("href")).toBe("/termux/diagnostics/processes")
  expect(screen.getByText("Python Hosting is disabled.")).toBeTruthy()
  expect(screen.queryByText("PocketHost Demo")).toBeNull()
  expect(screen.queryByRole("alert")).toBeNull()
})

it("keeps the previous owned log output through a same-project refresh", async () => {
  const delay = { gate: undefined as Promise<void> | undefined }
  let releaseRead!: () => void
  const requests = setup(true, () => delay.gate ?? Promise.resolve())
  render(<MemoryRouter><RuntimeLogsPage /></MemoryRouter>)
  await screen.findByText(/static published/)
  const output = screen.getByLabelText("Project log lines")
  const before = requests.mock.calls.length
  delay.gate = new Promise(resolve => { releaseRead = resolve })
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
  await waitFor(() => expect(requests.mock.calls.length).toBeGreaterThan(before))
  expect(screen.getByLabelText("Project log lines")).toBe(output)
  expect(screen.getByText("Reading bounded project logs…")).toBeTruthy()
  await act(async () => { releaseRead() })
  await waitFor(() => expect(screen.getByText("Project log output.")).toBeTruthy())
  expect(screen.getByLabelText("Project log lines")).toBe(output)
})

it("shares project selection, search, redaction and a scoped project link with Python", async () => {
  const requests = setup(true)
  render(<MemoryRouter><RuntimeLogsPage /></MemoryRouter>)
  await screen.findByText(/static published/)
  expect(requests.mock.calls.some(([url]) => String(url).includes(pythonId + "/logs"))).toBe(false)
  fireEvent.click(screen.getByRole("button", { name: "Example Python (Python)" }))
  await screen.findByText(/ERROR Python example/)
  expect(screen.getByRole("link", { name: "Open this project" }).getAttribute("href"))
    .toBe("/projects?runtime=python&project=" + pythonId + "&tab=logs")
  expect(screen.queryByText(/private-python/)).toBeNull()
  expect(screen.getByText(/sensitive log line hidden/)).toBeTruthy()
  fireEvent.change(screen.getByRole("textbox", { name: "Search logs" }), { target: { value: "python started" } })
  expect(screen.getByLabelText("Project log lines").textContent).toBe("Python started")
  expect(requests.mock.calls.filter(([url]) => String(url).includes(pythonId + "/logs"))).toHaveLength(1)
})

it("does not fetch Python logs for a draft or an unverified runtime", async () => {
  const requests = setup(true, undefined, { project: { ...pythonProject, state: "unknown" } })
  render(<MemoryRouter initialEntries={["/runtime-logs?project=python:" + pythonId]}><RuntimeLogsPage /></MemoryRouter>)
  await screen.findByText("Refresh to verify application state before reading logs.")
  expect(requests.mock.calls.some(([url]) => String(url).endsWith("/logs"))).toBe(false)
})

it("keeps a Python draft in the picker without requesting runtime logs", async () => {
  const requests = setup(true, undefined, {
    project: { ...pythonProject, state: "not-provisioned", port: null, activeRelease: null, lastGoodRelease: null },
  })
  render(<MemoryRouter initialEntries={["/runtime-logs?project=python:" + pythonId]}><RuntimeLogsPage /></MemoryRouter>)
  await screen.findByText("Deploy the application to view runtime logs.")
  expect(requests.mock.calls.some(([url]) => String(url).endsWith("/logs"))).toBe(false)
})

it("does not select protected Python projects without owner access", async () => {
  const requests = setup(true, undefined, { accessMode: "protected" })
  render(<MemoryRouter initialEntries={["/runtime-logs?project=python:" + pythonId]}><RuntimeLogsPage /></MemoryRouter>)
  await screen.findByText("Owner access is required for Python logs.")
  expect(screen.queryByRole("button", { name: "Example Python (Python)" })).toBeNull()
  expect(requests.mock.calls.some(([url]) => String(url).endsWith("/logs"))).toBe(false)
})

it("rejects logs from a different Python release instead of displaying them", async () => {
  setup(true, undefined, { observedRelease: "r-" + "f".repeat(32) })
  render(<MemoryRouter initialEntries={["/runtime-logs?project=python:" + pythonId]}><RuntimeLogsPage /></MemoryRouter>)
  await screen.findByText("Project logs unavailable or ownership unverified.")
  expect(screen.queryByLabelText("Project log lines")).toBeNull()
})
