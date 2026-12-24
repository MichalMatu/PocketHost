import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { renderWithToast as render } from "./helpers/render-with-toast"
import { afterEach, expect, it, vi } from "vitest"
import { MemoryRouter } from "react-router-dom"
import SitesPage from "@/app/sites/page"
import { PanelAuthContext } from "@/app/security/panel-auth-client"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title }: { children: ReactNode; title?: string }) => <main><h1>{title}</h1>{children}</main>,
}))

const id = "site-" + "a".repeat(32)
const path = "/api/v1/sites/" + id
const status = { state: "configured", entry: "remote", username: "fixture", authenticated: true, localControl: false, loginRequired: true } as const
const statusOff = { state: "configured", entry: "remote", authenticated: false, localControl: false, loginRequired: true } as const
const project = {
  id, name: "Fixture Static site", kind: "static-site", state: "stopped", port: 19080,
  activeRelease: "r-" + "b".repeat(32), previousRelease: null, canRollback: false,
  pid: null, startTicks: null, fileCount: 1, bytes: 42, releases: 1,
  memoryBytes: null, uptimeSeconds: null, healthy: null, history: [],
}
const ok = (body: object) => ({ ok: true, json: async () => body })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
it("uses the native Static catalog and confirms Start and Stop through the same shared view", async () => {
  let site = project
  const refresh = vi.fn(async () => statusOff)
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/v1/sites") return ok({ sites: [site] })
    if (url === path) return ok({ site })
    if (url === path + "/start") {
      expect(init?.method).toBe("POST")
      expect((init?.headers as Record<string, string>)["X-PocketHost-Intent"]).toBe("owned-sites")
      expect(init?.body).toBeUndefined()
      site = { ...site, state: "running", pid: 14, startTicks: "200" }
      return ok({ site })
    }
    if (url === path + "/stop") {
      expect(init?.method).toBe("POST")
      expect((init?.headers as Record<string, string>)["X-PocketHost-Intent"]).toBe("owned-sites")
      site = { ...site, state: "stopped", pid: null, startTicks: null }
      return ok({ site })
    }
    throw Error("Unexpected request " + url)
  })
  vi.stubGlobal("fetch", fetcher)
  render(<PanelAuthContext.Provider value={{ status, refresh }}>
    <MemoryRouter initialEntries={["/sites"]}><SitesPage /></MemoryRouter>
  </PanelAuthContext.Provider>)
  const link = await screen.findByRole("link", { name: /Fixture Static site/ })
  fireEvent.click(link)
  const start = await screen.findByRole("button", { name: "Start" })
  fireEvent.click(start)
  const stop = await screen.findByRole<HTMLButtonElement>("button", { name: "Stop", exact: true })
  await vi.waitFor(() => expect(stop.disabled).toBe(false))
  expect(fetcher.mock.calls.some(([url]) => url === path)).toBe(true)
  for (const label of ["Files", "Deployments", "Logs", "Public access", "Backups", "Settings"]) {
    expect(screen.getAllByText(label).length).toBeGreaterThan(0)
  }
  fireEvent.click(screen.getByRole("button", { name: "Stop", exact: true }))
  const initial = await screen.findByRole("dialog", { name: "Stop site", exact: true })
  expect(fetcher.mock.calls.some(([url]) => url === path + "/stop")).toBe(false)
  fireEvent.click(within(initial).getByRole("button", { name: "Cancel", exact: true }))
  expect(fetcher.mock.calls.some(([url]) => url === path + "/stop")).toBe(false)
  await vi.waitFor(() => expect(screen.queryByRole("dialog", { name: "Stop site", exact: true })).toBeNull())
  const stopAgain = await screen.findByRole<HTMLButtonElement>("button", { name: "Stop", exact: true })
  await vi.waitFor(() => expect(stopAgain.disabled).toBe(false))
  fireEvent.click(stopAgain)
  const confirmation = await screen.findByRole("dialog", { name: "Stop site", exact: true })
  fireEvent.click(within(confirmation).getByRole("button", { name: "Stop", exact: true }))
  expect(await screen.findByRole("button", { name: "Start", exact: true })).toBeTruthy()
  expect(fetcher.mock.calls.filter(([url]) => url === path + "/stop")).toHaveLength(1)
  expect(fetcher.mock.calls.every(([url]) => ["/api/v1/sites", path, path + "/start", path + "/stop"].includes(url))).toBe(true)
})

it("creates one stopped draft through the protected native form and confirms catalog readback", async () => {
  const name = "Fixture stopped draft"
  const catalog = "/api/v1/sites"
  const draft = { ...project, name, activeRelease: null, fileCount: 0, bytes: 0, releases: 0 }
  let created = false
  let confirmed = false
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === catalog + "/" && init?.method === "POST") {
      expect(created).toBe(false)
      expect((init.headers as Record<string, string>)["X-PocketHost-Intent"]).toBe("owned-sites")
      expect(JSON.parse(String(init.body))).toEqual({ name })
      created = true
      return { ...ok({ site: draft }), status: 201 }
    }
    if (url === catalog && (!init?.method || init.method === "GET")) {
      if (created) confirmed = true
      return ok({ sites: created ? [draft] : [] })
    }
    if (url === path && (!init?.method || init.method === "GET")) {
      expect(confirmed).toBe(true)
      return ok({ site: draft })
    }
    throw Error("Unexpected request " + url)
  })
  vi.stubGlobal("fetch", fetcher)
  render(<PanelAuthContext.Provider value={{ status, refresh: vi.fn(async () => statusOff) }}>
    <MemoryRouter initialEntries={["/sites"]}><SitesPage /></MemoryRouter>
  </PanelAuthContext.Provider>)
  const add = await screen.findByRole<HTMLButtonElement>("button", { name: "Add website", exact: true })
  await vi.waitFor(() => expect(add.disabled).toBe(false))
  fireEvent.click(add)
  const input = await screen.findByRole("textbox", { name: "Site name" })
  expect(screen.getByLabelText("Source")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Create and start" })).toBeNull()
  expect(screen.queryByRole("button", { name: "Start", exact: true })).toBeNull()
  fireEvent.change(input, { target: { value: name } })
  fireEvent.click(screen.getByRole("button", { name: "Create site", exact: true }))
  await vi.waitFor(() => expect(confirmed).toBe(true))
  expect(await screen.findByRole("heading", { name: "Website details" })).toBeTruthy()
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === "POST").map(([url]) => url)).toEqual([catalog + "/"])
})
