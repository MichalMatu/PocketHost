import * as React from "react"
import { act, fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title, onRefresh }: {
    children: React.ReactNode; title?: string; onRefresh?: () => void
  }) => <>
    {onRefresh && <header><button onClick={onRefresh}>Refresh</button></header>}
    <main>{title && <h1 className="sr-only">{title}</h1>}{children}</main>
  </>,
}))

import ProjectsPage from "@/app/projects/page"
import BackupsPage from "@/app/termux/backups-page"
import SitesPage from "@/app/sites/page"
import RuntimeLogsPage from "@/app/runtime-logs/page"
import { HostingProjectRow } from "@/components/hosting-project-row"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it("shares the same whole-row layout for a link and guarded button", () => {
  render(<MemoryRouter>
    <HostingProjectRow name="Static site" status="running" metadata={<span>Port 19080</span>} to="/sites/owned" />
    <HostingProjectRow name="Node project" status="Source ready" selected={false} disabled={true} onSelect={vi.fn()} />
  </MemoryRouter>)
  const link = screen.getByRole("link", { name: "Static site" })
  const button = screen.getByRole("button", { name: "Node project" })
  expect(link.className).toBe(button.className)
  expect(link.getAttribute("href")).toBe("/sites/owned")
  expect(button.hasAttribute("disabled")).toBe(true)
  expect(link.hasAttribute("data-hosting-project-row")).toBe(true)
  expect(button.hasAttribute("data-hosting-project-row")).toBe(true)
})

it.each(["/projects", "/projects/new", "/projects/backups", "/projects/diagnostics", "/projects/node-" + "a".repeat(32)])(
  "never flashes the owner token while the trusted-LAN catalog resolves on %s", async path => {
    let release!: () => void
    const pending = new Promise<void>(resolve => { release = resolve })
    const fetcher = vi.fn(async () => {
      await pending
      return { ok: true, status: 200, json: async () => ({ accessMode: "trusted-lan", projects: [] }) }
    })
    vi.stubGlobal("fetch", fetcher)
    render(<MemoryRouter initialEntries={[path]}><ProjectsPage /></MemoryRouter>)
    expect(screen.queryByLabelText("Node owner token")).toBeNull()
    await waitFor(() => expect(fetcher).toHaveBeenCalled())
    expect(screen.queryByLabelText("Node owner token")).toBeNull()
    await act(async () => { release(); await pending })
    expect(screen.queryByLabelText("Node owner token")).toBeNull()
  },
)

it("links a resolved protected catalog to central Security without a token input", async () => {
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  vi.stubGlobal("fetch", vi.fn(async () => {
    await pending
    return { ok: true, status: 200, json: async () => ({ accessMode: "protected", projects: [] }) }
  }))
  render(<MemoryRouter initialEntries={["/projects"]}><ProjectsPage /></MemoryRouter>)
  expect(screen.queryByLabelText("Node owner token")).toBeNull()
  expect(screen.getByText("Loading Node.js applications…")).toBeTruthy()
  await act(async () => { release(); await pending })
  const security = await screen.findByRole("link", { name: "Security" })
  expect(security.getAttribute("href")).toBe("/security")
  expect(screen.getByText(/Management locked/)).toBeTruthy()
  expect(screen.queryByLabelText("Node owner token")).toBeNull()
  expect(screen.queryByText("Loading Node.js applications…")).toBeNull()
})

it.each([
  ["Static catalog", "/sites", SitesPage],
  ["Static detail", "/sites/site-" + "a".repeat(32), SitesPage],
  ["Legacy logs", "/runtime-logs", RuntimeLogsPage],
] as const)("reserves inert loading space for %s without mounting a token input", async (_name, path, Page) => {
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    await pending
    expect(init?.method === undefined || init.method === "GET").toBe(true)
    return { ok: true, status: 200, json: async () => String(input) === "/api/v1/sites"
      ? { sites: [] } : { accessMode: "trusted-lan", projects: [] } }
  })
  vi.stubGlobal("fetch", fetcher)
  const { container } = render(<MemoryRouter initialEntries={[path]}><Page /></MemoryRouter>)
  expect(container.querySelector("[data-hosting-loading]")).toBeTruthy()
  expect(screen.queryByLabelText("Node owner token")).toBeNull()
  await waitFor(() => expect(fetcher).toHaveBeenCalled())
  await act(async () => { release(); await pending })
  await waitFor(() => expect(container.querySelector("[data-hosting-loading]")).toBeNull())
})

it("redirects legacy Node backups to Project backups without enabling mutations", async () => {
  const calls = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    expect(options?.method ?? "GET").toBe("GET")
    const url = String(input)
    const value = url === "/api/v1/node-projects" ? { accessMode: "trusted-lan", projects: [] } :
      url === "/api/v1/node-projects/backup" ? {
        backup: { initialized: true, repositoryPresent: true, keyPresent: true }, backupsEnabled: false,
      } : url === "/api/v1/node-projects/backup/snapshots" ? { snapshots: [] } :
        url.endsWith("/project-backups") ? { snapshots: [], enabled: false } : null
    return { ok: value !== null, status: value === null ? 404 : 200, json: async () => value }
  })
  vi.stubGlobal("fetch", calls)
  const { container } = render(<MemoryRouter initialEntries={["/projects/backups"]}><Routes>
    <Route path="/projects/backups" element={<ProjectsPage />} />
    <Route path="/backups" element={<p>System backups destination</p>} />
    <Route path="/project-backups" element={<BackupsPage />} />
  </Routes></MemoryRouter>)
  await screen.findByRole("heading", { name: "Full project backups" })
  expect(screen.queryByText("System backups destination")).toBeNull()
  const heading = await screen.findByRole("heading", { name: "Legacy aggregate Node backups" })
  const card = heading.closest('[data-slot="card"]')
  expect(card).toBeTruthy()
  expect(card?.querySelector('[data-slot="card"]')).toBeNull()
  expect(container.querySelector('[data-slot="card"] [data-slot="card"]')).toBeNull()
  await screen.findByText("0 verified snapshot entries")
  expect(screen.queryByRole("button", { name: "Inspect Node backups" })).toBeNull()
  expect(screen.queryByRole("button", { name: "List Node snapshots" })).toBeNull()
  expect((screen.getByRole("button", { name: "Create Node backup" }) as HTMLButtonElement).disabled).toBe(true)
  expect(screen.queryByRole("button", { name: "Applications" })).toBeNull()
  expect(calls.mock.calls.every(([, options]) => (options?.method ?? "GET") === "GET")).toBe(true)
})

it("does not read host diagnostics on the Node catalog, including Refresh", async () => {
  const requests = vi.fn(async (input: RequestInfo | URL) => {
    if (String(input) !== "/api/v1/node-projects") throw new Error("Unexpected catalog request")
    return { ok: true, status: 200, json: async () => ({ accessMode: "trusted-lan", projects: [] }) }
  })
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter initialEntries={["/projects"]}><ProjectsPage /></MemoryRouter>)
  await waitFor(() => expect(screen.queryByText("Loading Node.js applications…")).toBeNull())
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
  await waitFor(() => expect(requests.mock.calls.length).toBeGreaterThanOrEqual(2))
  await act(async () => {})
  expect(requests.mock.calls.every(([url]) => String(url) === "/api/v1/node-projects")).toBe(true)
  expect(screen.queryByLabelText("Node hosting status")).toBeNull()
})

it("retains read-only diagnostics on the explicit Node diagnostics route", async () => {
  const requests = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    const data = url === "/api/v1/node-projects" ? { accessMode: "trusted-lan", projects: [] } :
      url.endsWith("/toolchain") ? { toolchain: { nodeVersion: "v22.0.0", npmVersion: "10.0.0" } } :
      url.endsWith("/registry") ? { registries: { modules: [], services: [], projects: [] } } : null
    return { ok: data !== null, status: data === null ? 404 : 200, json: async () => data }
  })
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter initialEntries={["/projects/diagnostics"]}><ProjectsPage /></MemoryRouter>)
  expect(await screen.findByText("Node: available · npm: 10.0.0")).toBeTruthy()
  expect(await screen.findByText("Registry: 0 modules · 0 services")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Add application" })).toBeNull()
})
