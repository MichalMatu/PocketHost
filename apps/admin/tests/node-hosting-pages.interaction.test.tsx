import * as React from "react"
import { afterEach, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, useNavigate } from "react-router-dom"
import { readProjectLogLines } from "@/lib/hosting-observability-client"
import { siteDetailPath } from "@/app/sites/site-route"
import { nodeDetailPath } from "@/app/projects/node-route"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title, onRefresh, refreshDisabled }: { children: React.ReactNode; title?: string; onRefresh?: () => void; refreshDisabled?: boolean }) => <>
    {onRefresh && <header><button onClick={onRefresh} disabled={refreshDisabled}>Refresh</button></header>}
    <main>{title && <h1 className="sr-only">{title}</h1>}{children}</main>
  </>,
}))

import DeploymentsPage from "@/app/deployments/page"
import HostingPage from "@/app/hosting/page"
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

function setup(enabled: boolean, before?: () => Promise<void>) {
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

it("Deployments shows only owned static and Node project histories", async () => {
  const requests = setup(true)
  render(<MemoryRouter><DeploymentsPage /></MemoryRouter>)
  await screen.findByText("Example static")
  await screen.findByText("Example Node")
  expect(screen.getByRole("heading", { level: 2, name: "Static sites" })).toBeTruthy()
  expect(screen.getByRole("heading", { level: 2, name: "Node.js applications" })).toBeTruthy()
  expect(screen.getByRole("link", { name: "Example static" }).getAttribute("href")).toBe(siteDetailPath(staticSite.id, "Versions"))
  expect(screen.getByRole("heading", { level: 1 }).classList.contains("sr-only")).toBe(true)
  expect(screen.getAllByRole("button", { name: "Refresh" })).toHaveLength(1)
  expect(screen.getByRole("button", { name: "Refresh" }).closest("header")).toBeTruthy()
  expect(screen.getByRole("link", { name: "Manage static sites" }).getAttribute("href")).toBe("/sites")
  expect(screen.getByRole("link", { name: "Manage Node projects" }).getAttribute("href")).toBe("/projects")
  expect(screen.getAllByText("Active release")).toHaveLength(2)
  const staticLink = screen.getByRole("link", { name: "Example static" })
  const nodeLink = screen.getByRole("link", { name: "Example Node" })
  expect(staticLink.hasAttribute("href")).toBe(true)
  expect(nodeLink.getAttribute("href")).toBe(nodeDetailPath(id, "deployments"))
  expect(screen.getAllByRole("link", { name: "Logs", exact: true })).toHaveLength(2)
  expect(screen.queryByRole("link", { name: "Open project" })).toBeNull()
  expect(screen.queryByText("Inventory checked.")).toBeNull()
  const staticHistory = screen.getByRole("list", { name: "Deployment history for Example static" })
  const nodeHistory = screen.getByRole("list", { name: "Deployment history for Example Node" })
  expect(staticHistory.closest("details")).toBeNull()
  expect(nodeHistory.closest("details")).toBeNull()
  expect(staticHistory.textContent).toMatch(/publish\s*new\s*→\s*r-/)
  expect(nodeHistory.textContent).toMatch(/start\s*r-/)
  expect(screen.queryByText("PocketHost Demo")).toBeNull()
  expect(requests.mock.calls.some(([input]) => String(input) === "/api/v1/owned-site/project")).toBe(false)
  expect(requests.mock.calls.every((call) => call[1]?.method === undefined)).toBe(true)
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
  expect(screen.getByRole("button", { name: "Example static (Static)" }).getAttribute("aria-pressed")).toBe("true")
  expect(screen.getByRole("link", { name: "Open Sites manager" }).getAttribute("href"))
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
    if (url === "/api/v1/node-projects" || url === "/api/v1/sites")
      return { ok: false, status: 404 }
    throw new Error("Unexpected endpoint " + url)
  })
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter><RuntimeLogsPage /></MemoryRouter>)
  await screen.findByText("No owned projects have been created.")
  expect(screen.getByText("Static hosting is disabled.")).toBeTruthy()
  expect(screen.getByText("Node Hosting is disabled.")).toBeTruthy()
  expect(screen.getByRole("link", { name: "Monitoring" }).getAttribute("href")).toBe("/observability")
  expect(screen.queryByText("PocketHost Demo")).toBeNull()
  expect(screen.queryByRole("alert")).toBeNull()
})

it("distinguishes both disabled Hosting modules from empty projects", async () => {
  const requests = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url === "/api/v1/sites" || url === "/api/v1/node-projects")
      return { ok: false, status: 404 }
    throw new Error("Unexpected endpoint " + url)
  })
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter><DeploymentsPage /></MemoryRouter>)
  await screen.findByText("Static hosting is not enabled on this panel.")
  await screen.findByText("Node Hosting is not enabled on this panel.")
  expect(screen.queryByText("No static sites yet.")).toBeNull()
  expect(screen.queryByText("No Node projects yet.")).toBeNull()
  expect(screen.queryByRole("alert")).toBeNull()
  expect(requests.mock.calls.some(([input]) => String(input).startsWith("/api/v1/owned-site"))).toBe(false)
})

it("shows independent empty states for enabled Hosting modules", async () => {
  const requests = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url === "/api/v1/sites") return { ok: true, status: 200, json: async () => ({ sites: [] }) }
    if (url === "/api/v1/node-projects") return { ok: true, status: 200, json: async () => ({ projects: [] }) }
    throw new Error("Unexpected endpoint " + url)
  })
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter><DeploymentsPage /></MemoryRouter>)
  await screen.findByText("No static sites yet.")
  await screen.findByText("No Node projects yet.")
  expect(screen.queryByRole("alert")).toBeNull()
  expect(requests.mock.calls.some(([input]) => String(input).startsWith("/api/v1/owned-site"))).toBe(false)
})

it("a failed static inventory does not hide the available Node catalog", async () => {
  const requests = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url === "/api/v1/sites") return { ok: false, status: 403 }
    if (url === "/api/v1/node-projects") return { ok: true, status: 200, json: async () => ({ projects: [] }) }
    throw new Error("Unexpected endpoint " + url)
  })
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter><DeploymentsPage /></MemoryRouter>)
  await screen.findByText("Static hosting access denied.")
  await screen.findByText("No Node projects yet.")
  expect(screen.queryByText("No static sites yet.")).toBeNull()
  expect(screen.getAllByRole("alert")).toHaveLength(1)
})

it("rejects malformed static inventory instead of treating it as empty", async () => {
  const requests = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url === "/api/v1/sites") return { ok: true, status: 200, json: async () => ({ sites: [{ id: "foreign" }] }) }
    if (url === "/api/v1/node-projects") return { ok: false, status: 404 }
    throw new Error("Unexpected endpoint " + url)
  })
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter><DeploymentsPage /></MemoryRouter>)
  await screen.findByText("Invalid static site inventory.")
  expect(screen.queryByText("No static sites yet.")).toBeNull()
  expect(screen.queryByText("PocketHost Demo")).toBeNull()
})

it("Hosting overview groups management and operations without duplicate instructional copy", async () => {
  setup(true)
  render(<MemoryRouter><HostingPage /></MemoryRouter>)
  await screen.findByText("Example Node")
  expect(screen.getByRole("heading", { level: 2, name: "Static Hosting" })).toBeTruthy()
  expect(screen.getByRole("heading", { level: 2, name: "Node.js Hosting" })).toBeTruthy()
  expect(screen.getByRole("link", { name: "Manage static websites" }).getAttribute("href")).toBe("/sites")
  expect(screen.getByRole("link", { name: "Manage Node.js projects" }).getAttribute("href")).toBe("/projects")
  expect(screen.getByRole("navigation", { name: "Hosting operations" })).toBeTruthy()
  expect(screen.getByRole("link", { name: "Deployment history" }).getAttribute("href")).toBe("/deployments")
  expect(screen.getByRole("link", { name: "Add project" }).getAttribute("href")).toBe("/hosting/new")
  expect(screen.queryByText(/Current inventory from PocketHost-owned/)).toBeNull()
})

it("Hosting overview never probes Node readiness; the project detail retains that action", async () => {
  const calls = setup(true)
  render(<MemoryRouter><HostingPage /></MemoryRouter>)
  await screen.findByText("Example Node")
  expect(screen.queryByRole("button", { name: /Check readiness/ })).toBeNull()
  expect(screen.queryByText("HTTP: not checked")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
  await screen.findByText("Example Node")
  expect(calls.mock.calls.some(([url]) => String(url).endsWith("/health"))).toBe(false)
})

it.each([
  ["Hosting", HostingPage],
  ["Deployments", DeploymentsPage],
] as const)("%s retains the same inventory rows while Refresh is pending", async (_name, Page) => {
  const delay = { gate: undefined as Promise<void> | undefined }
  let releaseRead!: () => void
  const requests = setup(true, () => delay.gate ?? Promise.resolve())
  render(<MemoryRouter><Page /></MemoryRouter>)
  const staticRow = await screen.findByText("Example static")
  const nodeRow = await screen.findByText("Example Node")
  const before = requests.mock.calls.length
  delay.gate = new Promise(resolve => { releaseRead = resolve })
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
  await waitFor(() => expect(requests.mock.calls.length).toBeGreaterThan(before))
  expect(screen.getByText("Example static")).toBe(staticRow)
  expect(screen.getByText("Example Node")).toBe(nodeRow)
  expect(document.querySelector("[data-hosting-loading]")).toBeNull()
  await act(async () => { releaseRead() })
  await waitFor(() => expect(screen.getByText("Example Node")).toBe(nodeRow))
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
