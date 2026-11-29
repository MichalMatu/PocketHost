import * as React from "react"
import { act, render, screen, waitFor, cleanup } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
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
import SitesPage from "@/app/sites/page"
import HostingPage from "@/app/hosting/page"
import DeploymentsPage from "@/app/deployments/page"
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

it("still renders the owner token for a resolved protected catalog", async () => {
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
  expect(await screen.findByLabelText("Node owner token")).toBeTruthy()
  expect(screen.queryByText("Loading Node.js applications…")).toBeNull()
})

it.each([
  ["Overview", "/hosting", HostingPage],
  ["Static catalog", "/sites", SitesPage],
  ["Static detail", "/sites/site-" + "a".repeat(32), SitesPage],
  ["Deployments", "/deployments", DeploymentsPage],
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

it("renders standalone Node backups as a single native card without nesting", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({
    ok: true, status: 200, json: async () => ({ accessMode: "trusted-lan", projects: [] }),
  })))
  const { container } = render(<MemoryRouter initialEntries={["/projects/backups"]}><ProjectsPage /></MemoryRouter>)
  await screen.findByRole("button", { name: "Inspect Node backups" })
  await waitFor(() => expect((screen.getByRole("button", { name: "Inspect Node backups" }) as HTMLButtonElement).disabled).toBe(false))
  expect(container.querySelectorAll('[data-slot="card"]')).toHaveLength(1)
  expect(container.querySelector('[data-slot="card"] [data-slot="card"]')).toBeNull()
  expect(screen.getByRole("button", { name: "Applications" }).closest('[data-slot="card-action"]')).toBeTruthy()
})
