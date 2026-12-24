import * as React from "react"
import { act, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { createMemoryRouter, RouterProvider } from "react-router-dom"
import { afterEach, beforeAll, expect, it, vi } from "vitest"
import { routes } from "@/config/routes"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title, onRefresh, refreshDisabled }: {
    children: React.ReactNode; title?: string; onRefresh?: () => void; refreshDisabled?: boolean
  }) => <>
    {onRefresh && <header><button onClick={onRefresh} disabled={refreshDisabled}>Refresh</button></header>}
    <main>{title && <h1 className="sr-only">{title}</h1>}{children}</main>
  </>,
}))

const first = {
  id: "site-" + "a".repeat(32), name: "First website", kind: "static-site", state: "stopped",
  port: 19080, activeRelease: null, previousRelease: null, canRollback: false,
  pid: null, startTicks: null, fileCount: 0, bytes: 0, releases: 0,
  memoryBytes: null, uptimeSeconds: null, healthy: null, history: [],
}
const second = { ...first, id: "site-" + "b".repeat(32), name: "Second website", port: 19081 }

// Keep the real lazy route configuration but pre-load its module outside the
// DOM query's 1-second timeout on the resource-constrained A8.
beforeAll(async () => {
  await import("@/app/sites/page")
}, 30_000)

afterEach(() => vi.unstubAllGlobals())

function mount(path: string) {
  const router = createMemoryRouter(routes.filter(route => route.path?.startsWith("/sites")), {
    initialEntries: [path],
  })
  render(<RouterProvider router={router} />)
  return router
}

it("separates the catalog, creation and one owned site's controls", async () => {
  const user = userEvent.setup()
  const fetcher = vi.fn(async (url: RequestInfo | URL, _options?: RequestInit) => String(url) === "/api/v1/sites"
    ? { ok: true, json: async () => ({ sites: [first, second] }) }
    : String(url) === "/api/v1/sites/" + first.id + "/logs"
      ? { ok: true, json: async () => ({ logs: ["owned static log"] }) }
      : String(url) === "/api/v1/sites/" + first.id + "/traffic?range=24h"
        ? { ok: true, json: async () => ({ projectId: first.id, state: "missing" }) }
        : String(url) === "/api/v1/sites/" + first.id + "/publication"
          ? { ok: true, json: async () => ({ publication: { siteId: first.id, state: "stopped", url: null, reason: null } }) }
          : String(url) === "/api/v1/sites/" + first.id + "/recovery-settings"
            ? { ok: true, json: async () => ({ recovery: { desired: "stopped", revision: 0, restoreOnBoot: false,
              restartOnCrash: false, pending: false, attempts: 0, lastAttemptAtMs: null } }) }
            : { ok: false, status: 404 })
  vi.stubGlobal("fetch", fetcher)
  const router = mount("/sites")
  const firstLink = await screen.findByRole("link", { name: first.name }, { timeout: 5000 })
  expect(screen.getByRole("link", { name: second.name })).toBeTruthy()
  const card = screen.getByRole("region", { name: "Static websites" })
  expect(card.getAttribute("data-slot")).toBe("card")
  expect(card.contains(firstLink)).toBe(true)
  expect(firstLink.textContent).not.toContain("Port " + first.port)
  expect(within(card).queryByRole("link", { name: /on Wi-Fi:/ })).toBeNull()
  expect(firstLink.textContent).not.toMatch(/files|KiB/)
  expect(screen.queryByText("Use the management panel only on a trusted LAN.")).toBeNull()
  expect(card.contains(screen.getByRole("button", { name: "Add website" }))).toBe(true)
  expect(screen.getByRole("heading", { level: 1 }).classList.contains("sr-only")).toBe(true)
  expect(screen.getAllByRole("button", { name: "Refresh" })).toHaveLength(1)
  expect(screen.getByRole("button", { name: "Refresh" }).closest("header")).toBeTruthy()
  expect(screen.queryByLabelText("Site name")).toBeNull()
  expect(screen.queryByRole("button", { name: "Delete permanently" })).toBeNull()
  await waitFor(() => expect(fetcher.mock.calls.map(([url]) => String(url)).sort()).toEqual(
    ["/api/v1/sites", "/api/v1/network-access", "/api/v1/sites/publications"].sort()))
  expect(fetcher.mock.calls.every(([, options]) => !options?.method || options.method === "GET")).toBe(true)
  await user.click(firstLink)
  expect(await screen.findByRole("tab", { name: "Overview" })).toBeTruthy()
  expect(screen.queryByText("Use the management panel only on a trusted LAN.")).toBeNull()
  const workspace = screen.getByRole("tablist", { name: "Website sections" }).closest("[data-project-workspace]")
  expect(workspace?.firstElementChild?.getAttribute("role")).toBe("tablist")
  expect(workspace?.firstElementChild?.nextElementSibling?.getAttribute("data-slot")).toBe("card")
  expect(workspace?.firstElementChild?.nextElementSibling?.contains(screen.getByRole("heading", { name: first.name }))).toBe(true)
  expect(screen.getByRole("button", { name: "Refresh" }).closest("header")).toBeTruthy()
  expect(screen.getAllByRole("button", { name: "Refresh" })).toHaveLength(1)
  expect(screen.getByRole("tab", { name: "Deployments" })).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Delete permanently" })).toBeNull()
  expect(fetcher.mock.calls.map(([url]) => String(url)).sort()).toEqual(
    ["/api/v1/sites", "/api/v1/network-access", "/api/v1/sites/publications"].sort())
  await user.click(await screen.findByRole("tab", { name: "Settings" }))
  const bootSetting = await screen.findByRole("checkbox", { name: "Start after device restart" }) as HTMLInputElement
  expect(bootSetting.checked).toBe(false)
  expect(await screen.findByRole("button", { name: "Archive project" })).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Delete permanently" })).toBeNull()
  expect(screen.getByRole("tab", { name: "Settings" }).getAttribute("aria-selected")).toBe("true")
  expect(screen.queryByRole("button", { name: "Edit starter HTML" })).toBeNull()
  await user.click(screen.getByRole("tab", { name: "Files" }))
  expect(await screen.findByRole("button", { name: "Edit starter HTML" })).toBeTruthy()
  expect(screen.getByText(/Edit index.html → Deploy HTML/)).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Publish to Internet" })).toBeNull()
  expect(screen.queryByRole("button", { name: "Delete permanently" })).toBeNull()
  expect(fetcher.mock.calls.map(([url]) => String(url)).sort()).toEqual([
    "/api/v1/sites", "/api/v1/network-access", "/api/v1/sites/publications",
    "/api/v1/sites/" + first.id + "/recovery-settings",
  ].sort())
  expect(fetcher.mock.calls.every(([, options]) => !options?.method || options.method === "GET")).toBe(true)
  expect(router.state.location.pathname).toBe("/sites/" + first.id)
  expect(screen.queryByText(second.name)).toBeNull()
  expect(screen.queryByLabelText("Site name")).toBeNull()
  await act(async () => { await router.navigate("/sites/" + first.id + "?tab=logs") })
  expect((await screen.findByRole("tab", { name: "Logs" })).getAttribute("aria-selected")).toBe("true")
  await screen.findByText("owned static log")
  expect(screen.queryByRole("button", { name: /Read logs|Refresh logs/ })).toBeNull()
  await user.click(screen.getByRole("button", { name: "Refresh", exact: true }))
  await waitFor(() => expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith("/logs"))).toHaveLength(2))
  await screen.findByText("owned static log")
  await user.click(screen.getByRole("tab", { name: "Traffic" }))
  await screen.findByText(/No collector snapshot/)
  expect(screen.queryByRole("button", { name: /Load traffic|Refresh traffic/ })).toBeNull()
  await user.click(screen.getByRole("button", { name: "Refresh", exact: true }))
  await waitFor(() => expect(fetcher.mock.calls.filter(([url]) => String(url).includes("/traffic?"))).toHaveLength(2))
  expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith("/logs"))).toHaveLength(2)
  await user.click(screen.getByRole("tab", { name: "Public access" }))
  const publicationPanel = screen.getByRole("tabpanel", { name: "Public access" })
  await waitFor(() => expect(within(publicationPanel).queryByText("Checking publication…")).toBeNull())
  expect((within(publicationPanel).getByRole("button", { name: "Publish to Internet" }) as HTMLButtonElement).disabled).toBe(true)
  expect(within(publicationPanel).queryByText("Not published")).toBeNull()
  expect(screen.queryByRole("button", { name: "Refresh publication" })).toBeNull()
  const publicationReads = () => fetcher.mock.calls.filter(([url]) => String(url) === "/api/v1/sites/" + first.id + "/publication")
  expect(publicationReads()).toHaveLength(1)
  await user.click(screen.getByRole("button", { name: "Refresh", exact: true }))
  await waitFor(() => expect(publicationReads()).toHaveLength(2))
  expect(screen.queryByRole("button", { name: "Show all sites" })).toBeNull()
  await act(async () => { await router.navigate("/sites") })
  await screen.findByRole("link", { name: second.name })
  await user.click(screen.getByRole("button", { name: "Add website" }))
  await screen.findByLabelText("Site name")
  expect(screen.queryByText("Use the management panel only on a trusted LAN.")).toBeNull()
  expect(router.state.location.pathname).toBe("/sites/new")
  expect(screen.queryByRole("button", { name: "Delete permanently" })).toBeNull()
  expect(screen.queryByText(first.name)).toBeNull()
  expect(screen.getByText("2 of 64 sites")).toBeTruthy()
})

it.each(["/sites/not-owned", "/sites?site=not-owned"])("never falls back to another site for %s", async path => {
  vi.stubGlobal("fetch", vi.fn(async (url: RequestInfo | URL) => String(url) === "/api/v1/sites"
    ? { ok: true, json: async () => ({ sites: [first] }) } : { ok: false, status: 404 }))
  mount(path)
  expect(await screen.findByText("Project not found. It may have been archived.", {}, { timeout: 5000 })).toBeTruthy()
  expect(screen.getByRole("link", { name: "Check Archives" }).getAttribute("href")).toBe("/archives")
  expect(screen.queryByText(first.name)).toBeNull()
  expect(screen.queryByRole("button", { name: "Delete permanently" })).toBeNull()
  expect(screen.queryByLabelText("Site name")).toBeNull()
})

it("preserves the creation latch across navigation within Static Hosting", async () => {
  const user = userEvent.setup()
  let finish!: () => void
  let created = false
  const pending = new Promise<void>(resolve => { finish = resolve })
  const fetcher = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    if (String(url) === "/api/v1/sites/" && init?.method === "POST") {
      await pending
      created = true
      return { ok: true, json: async () => ({ site: first }) }
    }
    if (String(url) === "/api/v1/sites")
      return { ok: true, json: async () => ({ sites: created ? [first] : [] }) }
    return { ok: false, status: 404 }
  })
  vi.stubGlobal("fetch", fetcher)
  const router = mount("/sites/new")
  await screen.findByText("No static sites yet.")
  await user.type(screen.getByLabelText("Site name"), first.name)
  await user.click(screen.getByRole("button", { name: "Create site" }))
  const creationState = () => screen.getByRole("button", { name: "Create site" }).closest("form")?.getAttribute("aria-busy")
  await waitFor(() => expect(creationState()).toBe("true"))
  await act(async () => { await router.navigate("/sites") })
  expect((await screen.findByRole("button", { name: "Add website" }) as HTMLButtonElement).disabled).toBe(true)
  await act(async () => { await router.navigate("/sites/new") })
  expect((await screen.findByRole("button", { name: "Create site" }) as HTMLButtonElement).disabled).toBe(true)
  await act(async () => { finish(); await pending })
  await waitFor(() => expect(creationState()).toBe("false"))
  expect(router.state.location.pathname).toBe("/sites/new")
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1)
})


it("keeps the static summary child structure unchanged during master refresh", async () => {
  const user = userEvent.setup()
  let releaseRead!: () => void
  const pending = new Promise<void>(resolve => { releaseRead = resolve })
  const fetcher = vi.fn(async (url: RequestInfo | URL) => {
    if (String(url) === "/api/v1/sites") {
      if (fetcher.mock.calls.filter(([address]) => String(address) === "/api/v1/sites").length > 1) await pending
      return { ok: true, json: async () => ({ sites: [first] }) }
    }
    if (String(url) === "/api/v1/sites/" + first.id + "/traffic?range=24h")
      return { ok: true, json: async () => ({ projectId: first.id, state: "missing" }) }
    return { ok: false, status: 404 }
  })
  vi.stubGlobal("fetch", fetcher)
  mount("/sites/" + first.id + "?tab=traffic")
  await screen.findByText(/No collector snapshot/)
  const card = screen.getByRole("heading", { name: first.name }).closest('[data-slot="card"]')
  const content = card?.querySelector('[data-slot="card-content"]')
  const before = Array.from(content?.children ?? [])
  expect(before.length).toBeGreaterThan(0)
  const status = card?.querySelector("[data-inventory-read-status]")
  expect(status?.textContent).toBe("")
  await user.click(screen.getByRole("button", { name: "Refresh", exact: true }))
  expect(status?.textContent).toBe("Reading owned site inventory…")
  expect(Array.from(content?.children ?? [])).toEqual(before)
  await act(async () => { releaseRead() })
  await waitFor(() => expect(status?.textContent).toBe(""))
  expect(Array.from(content?.children ?? [])).toEqual(before)
})

it("uses the shared backup panel for the exact static project", async () => {
  const snapshot = "c".repeat(64)
  const url = "/api/v1/sites/" + first.id + "/project-backups"
  let captured = false
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const address = String(input)
    if (address === "/api/v1/sites") return { ok: true, json: async () => ({ sites: [first, second] }) }
    if (address === url) {
      if (init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({ approved: true, archived: false })
        captured = true
        return { ok: true, json: async () => ({ projectId: first.id, snapshot, scope: "full-project", bytes: 42 }) }
      }
      return { ok: true, json: async () => ({ enabled: true, snapshots: captured ? [{
        projectId: first.id, snapshot, time: "2026-12-16T00:00:00Z", scope: "full-project", logicalBytes: 42,
      }] : [] }) }
    }
    return { ok: false, status: 404 }
  })
  vi.stubGlobal("fetch", fetcher)
  const router = mount("/sites/" + first.id)
  await userEvent.setup().click(await screen.findByRole("tab", { name: "Backups" }))
  await screen.findByText("No project backups")
  expect(router.state.location.search).toBe("?tab=backups")
  await userEvent.setup().click(screen.getByRole("button", { name: "Create backup" }))
  await screen.findByText(snapshot.slice(0, 12))
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === "POST").map(([address]) => String(address))).toEqual([url])
  expect(fetcher.mock.calls.some(([address]) => String(address).includes(second.id))).toBe(false)
})

it("moves keyboard focus between a site, its Logs tab and the catalog without a write", async () => {
  const requests = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const path = String(input)
    expect(options?.method ?? "GET").toBe("GET")
    if (path === "/api/v1/sites") return { ok: true, json: async () => ({ sites: [first] }) }
    if (path.endsWith("/logs")) return { ok: true, json: async () => ({ logs: ["owned keyboard log"] }) }
    return { ok: false, status: 404 }
  })
  vi.stubGlobal("fetch", requests)
  const router = mount("/sites")
  const user = userEvent.setup()
  const row = await screen.findByRole("link", { name: first.name }, { timeout: 5000 })
  row.focus()
  await user.keyboard("{Enter}")
  const title = await screen.findByRole("heading", { name: first.name }, { timeout: 5000 })
  expect(document.activeElement).toBe(title)
  const logs = screen.getByRole("tab", { name: "Logs" })
  logs.focus()
  await user.keyboard("{Enter}")
  await screen.findByText("owned keyboard log")
  expect(document.activeElement).toBe(logs)
  await act(async () => { await router.navigate(-1) })
  const catalog = await screen.findByRole("heading", { level: 2, name: "Static websites" })
  expect(document.activeElement).toBe(catalog)
}, 15000)
