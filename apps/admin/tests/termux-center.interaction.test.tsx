import * as React from "react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { parseH3Files, parseH3Tools } from "@/lib/termux-center-schema"
import { navGroups } from "@/config/navigation"
import { routes } from "@/config/routes"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, onRefresh, refreshDisabled }: { children: React.ReactNode; onRefresh?: () => void; refreshDisabled?: boolean }) => <main>
    {onRefresh && <header><button disabled={refreshDisabled} onClick={onRefresh}>Refresh</button></header>}
    {children}
  </main>,
}))
import TermuxCenterPage from "@/app/termux/page"
import LocalAgentPage from "@/app/local-agent/page"
import { NodeBackupPanel } from "@/app/projects/node-backup-panel"
import { PackageManager } from "@/app/termux/package-manager"
import { capabilityIds, parseCapabilityReport } from "@/app/termux/capability-schema"
import BackupsPage from "@/app/termux/backups-page"
import SitesPage from "@/app/sites/page"

const time = "2026-11-07T13:00:00.000Z"
const siteId = "site-" + "a".repeat(32)
const releaseId = "r-" + "b".repeat(32)
const observation = {
  version: 1, mode: "read-only", observedAt: time,
  host: {
    version: 1, mode: "read-only", platform: "termux", observedAt: time,
    runtime: { nodeVersion: "v26.0.0", architecture: "arm64", systemUptimeSeconds: 1,
      totalMemoryMiB: 4000, freeMemoryMiB: 1200, storage: null },
    services: ["tunnel","ssh","mqtt","local-agent"].map(id => ({
      id, label: id, ownership: "external", state: "running",
    })),
  },
  metrics: {
    cpuPercent: { state: "unavailable", observedAt: time, value: null },
    batteryPercent: { state: "unavailable", observedAt: time, value: null },
    network: { state: "unavailable", observedAt: time, value: null },
  },
  packages: { state: "ok", observedAt: time, truncated: false,
    installed: [{ ecosystem: "termux", name: "curl", version: "8.0" }],
    updates: { state: "unknown", candidates: [] } },
  processes: { state: "ok", observedAt: time, partial: true, truncated: false, processes: [] },
  history: [], diagnostics: { state: "unavailable", events: [] }, alerts: [],
}
const site = {
  id: siteId, name: "H3 fixture site", kind: "static-site", state: "stopped",
  port: 19080, activeRelease: releaseId, previousRelease: null,
  canRollback: false, pid: null, startTicks: null, fileCount: 2, bytes: 80,
  releases: 1, memoryBytes: null, uptimeSeconds: null, healthy: null, history: [],
}
const tools = {
  version: 1, mode: "read-only",
  tools: [
    { id: "restic", purpose: "backup", state: "not-detected" },
    { id: "ttyd", purpose: "terminal", state: "not-detected" },
    { id: "cloudcmd", purpose: "files", state: "not-detected" },
    { id: "termux-api", purpose: "android", state: "unavailable" },
  ],
}
const catalog = {
  version: 1, mode: "read-only", evidence: "file-presence-dpkg-and-readiness",
  packageEvidence: "available",
  capabilities: capabilityIds.map(id => ({
    id, purpose: "hosting", readiness: id === "nodejs" ? "healthy" : id === "restic" ? "configured" : id === "ttyd" ? "stopped" : id === "cloudflared" ? "running" : "unknown",
    state: id === "nodejs" ? "detected" : "not-detected",
    packageCandidate: id === "cloudcmd" ? null : id,
    packageCandidates: id === "nodejs" ? ["nodejs", "nodejs-lts"] : id === "cloudcmd" ? [] : [id],
    packageState: id === "nodejs" ? "installed" : id === "cloudcmd" ? "not-applicable" : "not-recorded",
    installedPackages: id === "nodejs" ? [{ name: "nodejs-lts", version: "24.22.3" }] : [],
  })),
}
const catalogPath = "/api/v1/termux-admin?mode=capability-catalog"
function mount(section: "packages" | "files" | "backups" | "terminal" | "agents" = "packages", readCatalog: () => Promise<unknown> = async () => catalog) {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    expect(init?.method ?? "GET").toBe("GET")
    const url = String(input)
    if (url === catalogPath) {
      const value = await readCatalog()
      return { ok: value !== null, json: async () => value }
    }
    const output = url.includes("mode=packages") ? { packages: [
        { name: "curl", version: "8.0" },
      ], truncated: false } :
      url === "/api/v1/observability" ? observation :
      url.includes("mode=services") ? { services: [
        { name: "cloudflared", registered: false, protected: true, state: "running", enabled: null },
        { name: "pockethost-panel", registered: false, protected: false, state: "running", enabled: true },
        { name: "pockethost-panel-watch", registered: false, protected: false, state: "running", enabled: true },
        { name: "cupsd", registered: false, protected: false, state: "stopped", enabled: false },
      ] } :
      url === "/api/v1/sites" ? { sites: [site] } :
      url === "/api/v1/termux-tools" ? tools :
      url.includes("mode=ssh-connections") ? { connections: [], activeSession: null, terminal: { running: false, url: null } } :
      url.includes("mode=file-roots") ? { roots: [
        { id: "home", available: true }, { id: "prefix", available: true },
        { id: "shared", available: false },
      ] } :
      url.includes("mode=browse-root") ? { path: "", entries: [
        { name: "note.md", kind: "file", bytes: 8 },
      ], truncated: false } :
      url.includes("mode=agent-capabilities") ? {
        version: 1, loginRequired: false, transport: "local-http",
        actions: ["package-preview"], path: "/api/v1/termux-admin", headers: {},
      } :
      url === "/api/v1/sites/" + siteId + "/files" ? { files: [
        { name: "index.html", bytes: 30 }, { name: "css/main.css", bytes: 50 },
      ] } : url === "/api/v1/sites/" + siteId + "/releases" ? { releases: [
        { id: releaseId, createdAt: time, fileCount: 2, bytes: 80, active: true, rollbackTarget: false },
      ] } : null
    return { ok: output !== null, json: async () => output }
  })
  vi.stubGlobal("fetch", mock)
  render(<MemoryRouter initialEntries={section === "agents" ? ["/local-agent?tab=api"] : undefined}>{section === "agents" ? <LocalAgentPage /> : <TermuxCenterPage section={section} />}</MemoryRouter>)
  return mock
}
afterEach(() => vi.unstubAllGlobals())

describe("H3 strict read-only contracts", () => {
  it("requires bounded fixed tool states, not shell commands", () => {
    expect(parseH3Tools(tools).tools).toHaveLength(4)
    expect(() => parseH3Tools({ ...tools, command: "rm -rf" })).toThrow()
    expect(() => parseH3Files({ files: [{ name: "../token", bytes: 1 }] })).toThrow()
    expect(() => parseH3Files({ files: Array(101).fill({ name: "index.html", bytes: 1 }) })).toThrow()
    expect(parseH3Files({ files: [{ name: "index.html", bytes: 1 }] })).toHaveLength(1)
  })
  it("keeps actual Termux routes and removes upstream examples", () => {
    const mainItems = navGroups.flatMap(group => group.items)
    for (const path of ["/packages", "/services/cloudflare", "/local-agent"]) {
      expect(mainItems.some(item => item.url === path)).toBe(true)
      expect(routes.some(route => route.path === path)).toBe(true)
    }
    for (const path of ["/files", "/archives", "/project-backups", "/backups", "/terminal", "/agents"]) {
      expect(mainItems.some(item => item.url === path)).toBe(false)
      expect(routes.some(route => route.path === path)).toBe(true)
    }
    // /system is an intentional compatibility redirect to Dashboard, not a second menu item.
    expect(routes.some(route => route.path === "/system")).toBe(true)
    expect(mainItems.some(item => item.url === "/system")).toBe(false)
    expect(mainItems.filter(item => item.url === "/dashboard")).toHaveLength(1)
    expect(mainItems.some(item => item.title === "Termux Control Center")).toBe(false)
    for (const path of ["/termux", "/dashboard"]) {
      expect(routes.some(route => route.path === path)).toBe(true)
    }
    for (const retired of ["/mail", "/auth/sign-in", "/errors/forbidden"]) {
      expect(routes.some(route => route.path === retired)).toBe(false)
    }
  })

  it("loads packages without fetching unrelated module inventories", async () => {
    const calls = mount("packages")
    await screen.findByText("curl")
    expect(screen.getByLabelText("Search packages")).toBeTruthy()
    const navigation = screen.getByRole("navigation", { name: "Termux sections" })
    expect(Array.from(navigation.querySelectorAll("a")).map(link => link.getAttribute("href"))).toEqual(["/packages", "/files", "/terminal", "/archives", "/project-backups", "/backups", "/settings/platform", "/termux/diagnostics", "/termux/diagnostics/processes"])
    expect(navigation.querySelector('[aria-current="page"]')?.getAttribute("href")).toBe("/packages")
    expect(screen.getAllByRole("button", { name: "Refresh" })).toHaveLength(1)
    expect(await screen.findByText("Node.js v26.0.0 · arm64")).toBeTruthy()
    expect(screen.queryByText("Available memory")).toBeNull()
    expect(screen.queryByText("Device uptime")).toBeNull()
    expect(screen.queryByText("Full Termux file manager")).toBeNull()
    expect(calls.mock.calls.some(call => String(call[0]) === "/api/v1/sites")).toBe(false)
  })

  it("shows observed readiness separately from executable and package evidence", async () => {
    const calls = mount("packages")
    expect(await screen.findByText("nodejs-lts · 24.22.3")).toBeTruthy()
    expect(screen.getByRole("table", { name: "Integration catalog" }).querySelectorAll("tbody tr")).toHaveLength(14)
    expect(screen.getByRole("columnheader", { name: "Readiness" })).toBeTruthy()
    expect(screen.getByRole("row", { name: /Node.js.*Healthy/ })).toBeTruthy()
    expect(screen.getByRole("row", { name: /Restic.*Configured/ })).toBeTruthy()
    expect(screen.getByRole("row", { name: /Cloudflared.*Running/ })).toBeTruthy()
    expect(screen.getByRole("row", { name: /ttyd.*Stopped/ })).toBeTruthy()
    expect(screen.getByRole("row", { name: /PostgreSQL.*Unknown/ })).toBeTruthy()
    expect(screen.getByText("Not mapped")).toBeTruthy()
    expect(calls.mock.calls.filter(([url]) => url === catalogPath)).toHaveLength(1)
  })

  it("rejects inconsistent and duplicate evidence", () => {
    expect(parseCapabilityReport(catalog).capabilities).toHaveLength(14)
    expect(() => parseCapabilityReport({ ...catalog, capabilities: Array(14).fill(catalog.capabilities[0]) })).toThrow()
    expect(() => parseCapabilityReport({ ...catalog, packageEvidence: "unavailable" })).toThrow()
    expect(() => parseCapabilityReport({ ...catalog, capabilities: catalog.capabilities.map(row => ({ ...row, readiness: "ready" })) })).toThrow()
  })

  it("keeps last catalog rows during refresh and a failed read", async () => {
    let finish!: (value: unknown) => void
    const pending = new Promise<unknown>(resolve => { finish = resolve })
    const read = vi.fn().mockResolvedValueOnce(catalog).mockReturnValueOnce(pending)
    mount("packages", read)
    const row = await screen.findByText("nodejs-lts · 24.22.3")
    await userEvent.setup().click(screen.getByRole("button", { name: "Refresh" }))
    await screen.findByText("Reading catalog…")
    expect(screen.getByText("nodejs-lts · 24.22.3")).toBe(row)
    expect(screen.getByText("Healthy")).toBeTruthy()
    await act(async () => { finish(null) })
    expect(await screen.findByText("Last successful sample · refresh failed")).toBeTruthy()
    expect(screen.getByText("nodejs-lts · 24.22.3")).toBe(row)
    expect(screen.getByText("Healthy")).toBeTruthy()
  })

  it("does not claim absence when the catalog is unavailable", async () => {
    mount("packages", async () => null)
    expect(await screen.findByText("Catalog unavailable")).toBeTruthy()
    expect(screen.queryByText("Not detected")).toBeNull()
  })

  it("does not query the integration catalog from Files", async () => {
    const calls = mount("files")
    await screen.findByRole("heading", { name: "Files" })
    expect(calls.mock.calls.some(([url]) => url === catalogPath)).toBe(false)
  })

  it("uses standard package selection and sorting targets without changing packages", async () => {
    const user = userEvent.setup()
    const calls = mount("packages")
    const item = await screen.findByRole("button", { name: "curl" })
    const sort = screen.getByRole("button", { name: /Package ↑/ })
    for (const control of [item, sort, screen.getByRole("tab", { name: "Installed" })]) {
      expect(control.classList.contains("h-8")).toBe(true)
    }
    expect(sort.closest("th")?.getAttribute("aria-sort")).toBe("ascending")
    await user.click(sort)
    expect(sort.closest("th")?.getAttribute("aria-sort")).toBe("descending")
    await user.click(item)
    expect(screen.getByRole("button", { name: "Preview removal" }).classList.contains("h-8")).toBe(true)
    expect(calls.mock.calls.every(call => (call[1]?.method ?? "GET") === "GET")).toBe(true)
  })

  it("Refresh reloads the full Termux package inventory", async () => {
    const user = userEvent.setup()
    const calls = mount("packages")
    await screen.findByRole("button", { name: "curl" })
    await user.click(screen.getByRole("button", { name: "Refresh" }))
    await waitFor(() => expect(calls.mock.calls.filter(call =>
      String(call[0]).includes("mode=packages"))).toHaveLength(2))
  })

  it("retains the package row and stable feedback during a repeated inventory read", async () => {
    let finish!: (response: { ok: boolean; json: () => Promise<unknown> }) => void
    const inventory = { packages: [{ name: "curl", version: "8.0" }], truncated: false }
    const pending = new Promise<{ ok: boolean; json: () => Promise<unknown> }>(resolve => { finish = resolve })
    const fetcher = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => inventory })
      .mockImplementationOnce(() => pending)
    vi.stubGlobal("fetch", fetcher)
    const view = render(<PackageManager />)
    const item = await screen.findByRole("button", { name: "curl" })
    const feedback = screen.getByRole("table", { name: "Installed packages" }).closest("[data-package-inventory]")?.nextElementSibling?.querySelector("[data-refresh-status]")
    expect(feedback).toBeTruthy()
    expect(screen.queryByText("Installed package inventory.")).toBeNull()
    view.rerender(<PackageManager refreshToken={1} />)
    await waitFor(() => expect(feedback?.getAttribute("aria-busy")).toBe("true"))
    const pendingFeedback = screen.getByText("Reading package inventory…")
    expect(pendingFeedback.closest("[data-refresh-status]")).toBe(feedback)
    expect(pendingFeedback.classList.contains("sr-only")).toBe(true)
    expect(screen.getByRole("button", { name: "curl" })).toBe(item)
    await act(async () => { finish({ ok: false, json: async () => ({}) }) })
    const unavailableFeedback = await screen.findByText("Termux inventory unavailable. Showing last successful result.")
    expect(screen.getByRole("button", { name: "curl" })).toBe(item)
    expect(unavailableFeedback).toBe(feedback)
    expect(unavailableFeedback.getAttribute("role")).toBe("status")
    expect(feedback?.classList.contains("text-destructive")).toBe(false)
    expect(fetcher.mock.calls.every(([, options]) => options?.method === "GET")).toBe(true)
  })

  it("keeps the package toolbar compact without repeating network guidance", async () => {
    mount("packages")
    await screen.findByText("curl")
    expect(screen.queryByRole("link", { name: "LAN only · no login" })).toBeNull()
    const toolbar = screen.getByRole("tablist", { name: "Package views" }).closest("[data-package-view-toolbar]")
    expect(toolbar?.querySelector('[aria-label="Package ecosystems"]')).toBeTruthy()
    const searchCatalog = screen.getByRole("button", { name: "Search catalog" }) as HTMLButtonElement
    expect(searchCatalog.disabled).toBe(true)
    expect(screen.getAllByRole("button", { name: "Search catalog" })).toHaveLength(1)
    expect(screen.queryByText(/This trusted-LAN development panel has no login/)).toBeNull()
  })

  it("renders one general-purpose File Manager without a hardcoded workspace shortcut", async () => {
    const user = userEvent.setup()
    const calls = mount("files")
    const listing = screen.getByLabelText("Files in current directory")
    expect(listing.querySelector("[data-content-loading]")).toBeTruthy()
    await screen.findByRole("heading", { name: "Files" })
    await waitFor(() => expect(listing.querySelector("[data-content-loading]")).toBeNull())
    expect(screen.getByRole("navigation", { name: "Termux sections" }).querySelector('[aria-current="page"]')?.getAttribute("href")).toBe("/files")
    expect(screen.getAllByRole("heading", { name: "Files" })).toHaveLength(1)
    const location = screen.getByRole("combobox", { name: "Location" })
    expect(screen.getByRole("option", { name: "Termux Home" })).toBeTruthy()
    expect(screen.getByRole("option", { name: "Termux System" })).toBeTruthy()
    expect(screen.getByRole("option", { name: "Phone Storage" })).toBeTruthy()
    for (const control of [screen.getByRole("button", { name: "Up" }), screen.getByRole("button", { name: "New directory" }), screen.getByRole("button", { name: "New / Edit text file" }), screen.getByLabelText("Import Termux file")]) {
      expect(control.classList.contains("h-8")).toBe(true)
    }
    expect(screen.getByLabelText("Import Termux file").getAttribute("type")).toBe("file")
    expect(screen.queryByRole("button", { name: "Workspace" })).toBeNull()
    expect(screen.queryByRole("navigation", { name: "Quick locations" })).toBeNull()
    await user.selectOptions(location, "prefix")
    await waitFor(() => expect(calls.mock.calls.some(call =>
      String(call[0]).includes("mode=browse-root&root=prefix"))).toBe(true))
    expect(screen.queryByRole("button", { name: "Inspect files" })).toBeNull()
    expect(calls.mock.calls.some(call => String(call[0]) === "/api/v1/sites")).toBe(false)
    expect(calls.mock.calls.every(call => (call[1]?.method ?? "GET") === "GET")).toBe(true)
  })

  it("opens a local shell and keeps SSH profiles on the same page with one terminal", async () => {
    let running = false
    const calls = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({ action: "terminal", name: "start" })
        running = true
        return { ok: true, json: async () => ({ terminal: { running, url: "/terminal/" } }) }
      }
      if (url === "/api/v1/termux-tools") return { ok: true, json: async () => ({
        ...tools, tools: tools.tools.map(tool => tool.id === "ttyd" ? { ...tool, state: "detected" } : tool),
      }) }
      return { ok: url.includes("mode=ssh-connections"), json: async () => ({
        connections: [], activeSession: null, terminal: { running, url: running ? "/terminal/" : null },
      }) }
    })
    vi.stubGlobal("fetch", calls)
    render(<MemoryRouter initialEntries={["/terminal?view=ssh"]}><TermuxCenterPage section="terminal" /></MemoryRouter>)
    const user = userEvent.setup()
    const open = await screen.findByRole("button", { name: "Open local shell" })
    await waitFor(() => expect((open as HTMLButtonElement).disabled).toBe(false))
    expect(screen.getByRole("heading", { name: "SSH connections" })).toBeTruthy()
    expect(document.querySelectorAll("iframe")).toHaveLength(0)
    await user.click(open)
    await user.click(await screen.findByRole("button", { name: "Start terminal" }))
    await waitFor(() => expect(document.querySelectorAll("iframe")).toHaveLength(1))
    expect(screen.getByRole("heading", { name: "SSH connections" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Disconnect terminal" })).toBeTruthy()
    expect(calls.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(1)
  })

  it("uses the same workspace navigation for Terminal without starting a session", async () => {
    const calls = mount("terminal")
    expect(screen.getByRole("navigation", { name: "Termux sections" }).querySelector('[aria-current="page"]')?.getAttribute("href")).toBe("/terminal")
    expect(screen.queryByRole("navigation", { name: "Terminal mode" })).toBeNull()
    expect(screen.getByRole("heading", { name: "Terminal session" })).toBeTruthy()
    expect(screen.getByRole("heading", { name: "SSH connections" })).toBeTruthy()
    expect(screen.queryByRole("link", { name: "SSH server" })).toBeNull()
    expect(await screen.findByRole("button", { name: "Install ttyd" })).toBeTruthy()
    expect(document.querySelectorAll("iframe")).toHaveLength(0)
    await waitFor(() => expect(calls.mock.calls.some(call => String(call[0]) === "/api/v1/termux-tools")).toBe(true))
    expect(calls.mock.calls.every(call => (call[1]?.method ?? "GET") === "GET")).toBe(true)
  })

  it("uses a standard control for copying the Agents API example", async () => {
    const calls = mount("agents")
    expect((await screen.findByRole("button", { name: "Copy example" })).classList.contains("h-8")).toBe(true)
    expect(screen.getByRole("tab", { name: "API" }).getAttribute("aria-selected")).toBe("true")
    await screen.findByText(/Registered actions:/)
    expect(calls.mock.calls.every(([url]) => String(url).includes("mode=agent-capabilities"))).toBe(true)
    expect(calls.mock.calls.every(call => (call[1]?.method ?? "GET") === "GET")).toBe(true)
  })

  it("keeps system backups distinct from immutable Hosting release history", async () => {
    const calls = mount("backups")
    expect(screen.queryByRole("region", { name: "Static recovery coverage" })).toBeNull()
    expect(screen.queryByRole("region", { name: "Node recovery coverage" })).toBeNull()
    expect(screen.getByRole("navigation", { name: "Termux sections" }).querySelector('[aria-current="page"]')?.getAttribute("href")).toBe("/backups")
    expect(screen.queryByText("Backup readiness")).toBeNull()
    expect(screen.queryByRole("link", { name: /website versions/i })).toBeNull()
    expect(screen.queryByRole("button", { name: "Refresh project coverage" })).toBeNull()
    for (const label of ["Create snapshot", "Create full backup"]) {
      expect(screen.getByRole("button", { name: label }).classList.contains("h-8")).toBe(true)
    }
    expect(screen.queryByText("View release history")).toBeNull()
    expect(screen.queryByText("Project recovery coverage")).toBeNull()
    for (const title of ["Workspace snapshots", "Encrypted Restic backups", "Full Termux backups with Restic"]) {
      expect(screen.getByRole("heading", { name: title, level: 2 }).closest('[data-slot="card"]')).toBeTruthy()
    }
    expect(screen.queryByText("1. PocketHost workspace")).toBeNull()
    expect(screen.queryByText("2. Encrypted workspace archive")).toBeNull()
    expect(screen.queryByText("3. Termux system archive")).toBeNull()
    await waitFor(() => expect(calls.mock.calls.filter(call => String(call[0]) === "/api/v1/termux-tools")).toHaveLength(1))
    await waitFor(() => expect((screen.getByRole("button", { name: "Refresh", exact: true }) as HTMLButtonElement).disabled).toBe(false))
    await userEvent.setup().click(screen.getByRole("button", { name: "Refresh", exact: true }))
    await waitFor(() => expect(calls.mock.calls.filter(call => String(call[0]) === "/api/v1/termux-tools")).toHaveLength(2))
    expect(calls.mock.calls.some(call => String(call[0]).startsWith("/api/v1/sites") || String(call[0]).startsWith("/api/v1/node-projects"))).toBe(false)
    expect(calls.mock.calls.every(call => (call[1]?.method ?? "GET") === "GET")).toBe(true)
  })

  it("automatically reads per-project and legacy Node backup inventories without mutations", async () => {
    const snapshotId = "a".repeat(64)
    const projectId = "python-" + "b".repeat(32)
    const calls = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.method ?? "GET").toBe("GET")
      const url = String(input)
      const value = url.endsWith("/archived") ? { archives: [] } : url === "/api/v1/node-projects" ? { accessMode: "trusted-lan", projects: [] } :
        url === "/api/v1/node-projects/backup" ? {
          backup: { initialized: true, repositoryPresent: true, keyPresent: true }, backupsEnabled: true,
        } : url === "/api/v1/node-projects/backup/snapshots" ? {
          snapshots: [{ id: snapshotId, time }],
        } : url.endsWith("/project-backups") ? {
          snapshots: url.startsWith("/api/v1/python-projects/") ? [{ projectId, snapshot: "c".repeat(64), time, scope: "full-project" }] : [], enabled: true,
        } : url === "/api/v1/termux-tools" ? tools :
          url === "/api/v1/sites" ? { sites: [] } : null
      return { ok: value !== null, status: value === null ? 404 : 200, json: async () => value }
    })
    vi.stubGlobal("fetch", calls)
    render(<MemoryRouter initialEntries={["/project-backups"]}><BackupsPage /></MemoryRouter>)
    await screen.findByText("1 verified snapshot entries")
    await screen.findByText(projectId)
    expect(screen.getByRole("heading", { name: "Full project backups" })).toBeTruthy()
    expect(screen.getByRole("heading", { name: "Legacy aggregate Node backups" })).toBeTruthy()
    expect(screen.getByText("Backup of all PocketHost-owned Node projects. Restore to isolated staging only.")).toBeTruthy()
    expect(calls.mock.calls.filter(([url]) => String(url).endsWith("/project-backups"))).toHaveLength(3)
    expect(screen.queryByText("Project recovery coverage")).toBeNull()
    expect(screen.queryByText("No archived projects")).toBeNull()
    expect(calls.mock.calls.some(([url]) => String(url).endsWith("/archived"))).toBe(false)
    expect(calls.mock.calls.some(([url]) => String(url) === "/api/v1/termux-tools")).toBe(false)
    expect(calls.mock.calls.some(([url]) => String(url) === "/api/v1/sites")).toBe(false)
    expect(screen.queryByRole("button", { name: "Inspect Node backups" })).toBeNull()
    expect(screen.queryByRole("button", { name: "List Node snapshots" })).toBeNull()
    expect(screen.queryByLabelText("Approve Node Restic operation")).toBeNull()
    expect((screen.getByRole("button", { name: "Create Node backup" }) as HTMLButtonElement).disabled).toBe(false)
    const user = userEvent.setup()
    await user.click(screen.getByRole("button", { name: "Refresh", exact: true }))
    await waitFor(() => expect(calls.mock.calls.filter(call => String(call[0]).endsWith("/backup/snapshots"))).toHaveLength(2))
    await waitFor(() => expect(calls.mock.calls.filter(([url]) => String(url).endsWith("/project-backups"))).toHaveLength(6))
    await waitFor(() => expect((screen.getByRole("button", { name: "Create Node backup" }) as HTMLButtonElement).disabled).toBe(false))
    expect(calls.mock.calls.every(([, options]) => (options?.method ?? "GET") === "GET")).toBe(true)
  })

  it("loads only archives on their direct route, with one flat menu", async () => {
    const calls = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.method ?? "GET").toBe("GET")
      return { ok: true, json: async () => ({ archives: [] }) }
    })
    vi.stubGlobal("fetch", calls)
    render(<MemoryRouter initialEntries={["/archives"]}><BackupsPage /></MemoryRouter>)
    await screen.findByText("No archived projects")
    expect(screen.getAllByRole("navigation", { name: "Termux sections" })).toHaveLength(1)
    expect(screen.getByRole("link", { name: "Archives" }).getAttribute("aria-current")).toBe("page")
    expect(screen.queryByRole("table", { name: "Archived projects" })).toBeNull()
    expect(screen.queryByText("Workspace snapshots")).toBeNull()
    expect(calls.mock.calls.map(([url]) => String(url)).sort()).toEqual(["/api/v1/node-projects/archived", "/api/v1/python-projects/archived", "/api/v1/sites/archived"])
  })

  it("keeps backup controls and migration section mounted while the first status is read", async () => {
    let finish!: (value: Record<string, unknown>) => void
    const pending = new Promise<Record<string, unknown>>(resolve => { finish = resolve })
    const getJson = vi.fn(() => pending)
    render(<NodeBackupPanel standalone autoInspect catalogReady ownerAuthorized busy={false}
      getJson={getJson} action={vi.fn()} onMessage={vi.fn()} />)
    const create = screen.getByRole("button", { name: "Create Node backup" }) as HTMLButtonElement
    const migration = screen.getByRole("region", { name: "Project migration recovery" })
    expect(create.disabled).toBe(true)
    await act(async () => { finish({ backup: { initialized: false, repositoryPresent: false, keyPresent: false }, backupsEnabled: true }); await pending })
    await screen.findByText("Node backup inventory checked.")
    expect(screen.getByRole("button", { name: "Create Node backup" })).toBe(create)
    expect(screen.getByRole("region", { name: "Project migration recovery" })).toBe(migration)
    expect(create.disabled).toBe(true)
    expect(getJson).toHaveBeenCalledTimes(1)
  })

  it("retains the backup inventory during refresh but pauses operations and clears failed reads", async () => {
    const snapshotId = "a".repeat(64)
    const report = { backup: { initialized: true, repositoryPresent: true, keyPresent: true }, backupsEnabled: true }
    const getJson = vi.fn(async (url: string): Promise<Record<string, unknown>> =>
      url.endsWith("/snapshots") ? { snapshots: [{ id: snapshotId, time }] } : report)
    const props = { standalone: true, autoInspect: true, catalogReady: true, ownerAuthorized: true,
      busy: false, getJson, action: vi.fn(), onMessage: vi.fn() }
    const view = render(<NodeBackupPanel {...props} />)
    await screen.findByText("1 verified snapshot entries")
    const table = screen.getByRole("table", { name: "Node snapshots" })
    const menuLabel = "Actions for snapshot " + snapshotId.slice(0, 12)
    expect(screen.queryByLabelText("Approve Node Restic operation")).toBeNull()
    expect((screen.getByRole("button", { name: menuLabel }) as HTMLButtonElement).disabled).toBe(false)
    let reject!: (error: Error) => void
    const pending = new Promise<Record<string, unknown>>((_, no) => { reject = no })
    getJson.mockImplementationOnce(() => pending)
    view.rerender(<NodeBackupPanel {...props} refreshVersion={1} />)
    expect(screen.getByRole("table", { name: "Node snapshots" })).toBe(table)
    expect(screen.getByText(snapshotId.slice(0, 12))).toBeTruthy()
    expect((screen.getByRole("button", { name: menuLabel }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole("button", { name: "Create Node backup" }) as HTMLButtonElement).disabled).toBe(true)
    await waitFor(() => expect(getJson).toHaveBeenCalledTimes(3))
    await act(async () => { reject(new Error("unavailable")); await pending.catch(() => {}) })
    await screen.findByText("Node backup inventory unavailable. Use Refresh to retry.")
    expect(screen.queryByRole("table", { name: "Node snapshots" })).toBeNull()
  })

  it("keeps the canonical Static catalog read-only and links to the exact owned site", async () => {
    const calls = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.method ?? "GET").toBe("GET")
      return String(input) === "/api/v1/sites"
        ? { ok: true, json: async () => ({ sites: [site] }) }
        : { ok: false, status: 404 }
    })
    vi.stubGlobal("fetch", calls)
    render(<MemoryRouter initialEntries={["/sites"]}><SitesPage /></MemoryRouter>)
    const link = await screen.findByRole("link", { name: site.name })
    expect(link.getAttribute("href")).toBe("/sites/" + siteId)
    expect(screen.getByText(/Port 19080/)).toBeTruthy()
    expect(screen.queryByText(siteId)).toBeNull()
    expect(calls.mock.calls.some(call => String(call[0]).endsWith("/health"))).toBe(false)
    expect(calls.mock.calls.every(call => (call[1]?.method ?? "GET") === "GET")).toBe(true)
  })

  it("keeps all service destinations directly accessible without a landing route", () => {
    const items = navGroups.flatMap(group => group.items).filter(item => item.url.startsWith("/services"))
    expect(items.map(item => item.url)).toEqual([
      "/services/cloudflare",
    ])
    expect(routes.some(route => route.path === "/services")).toBe(false)
    expect(routes.some(route => route.path === "/services/autostart")).toBe(true)
    expect(items.some(item => item.url === "/services/autostart")).toBe(false)
    expect(routes.some(route => route.path === "/services/hosting")).toBe(true)
    expect(items.some(item => item.url === "/services/hosting")).toBe(false)
    expect(routes.some(route => route.path === "/services/health")).toBe(true)
    expect(items.some(item => item.url === "/services/health")).toBe(false)
    for (const path of ["/services/cloudflare", "/services/ssh", "/services/mqtt"]) {
      expect(routes.some(route => route.path === path)).toBe(true)
      expect(items.some(item => item.url === path)).toBe(path === "/services/cloudflare")
    }
    expect(items.every(item => routes.some(route => route.path === item.url))).toBe(true)
  })
})
