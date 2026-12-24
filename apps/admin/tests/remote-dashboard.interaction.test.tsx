import { cleanup, render, screen, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"
import SystemPage from "@/app/termux/system-page"
import { PanelAuthContext } from "@/app/security/panel-auth-client"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title }: { children: ReactNode; title?: string }) => <main><h1>{title}</h1>{children}</main>,
}))

const lanOnlyNote = "For Android CPU, battery, DNS and charts, open PocketHost on your local network."

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
it("uses the native Dashboard cards with only the admitted data request", async () => {
  const status = { state: "configured", entry: "remote", username: "fixture", authenticated: true, localControl: false, loginRequired: true } as const
  const fetcher = vi.fn(async (_url: string) => ({
    ok: true, json: async () => ({ uptimeSeconds: 180, memoryUsedBytes: 256 * 1024 ** 2, memoryTotalBytes: 1024 ** 3 }),
  }))
  vi.stubGlobal("fetch", fetcher)
  render(<PanelAuthContext.Provider value={{ status, refresh: async () => status }}><MemoryRouter><SystemPage /></MemoryRouter></PanelAuthContext.Provider>)
  expect(screen.getByRole("heading", { name: "Dashboard" })).toBeTruthy()
  await waitFor(() => expect(fetcher).toHaveBeenCalledWith("/api/v1/remote-panel/overview",
    expect.objectContaining({ credentials: "same-origin", cache: "no-store" })))
  expect(await screen.findByText(/768/)).toBeTruthy()
  expect(screen.getByText("Uptime")).toBeTruthy()
  expect(screen.getByText(lanOnlyNote)).toBeTruthy()
  expect(screen.queryByRole("group", { name: "History window" })).toBeNull()
  expect(fetcher.mock.calls.every(([url]) => url === "/api/v1/remote-panel/overview")).toBe(true)
})

it("reports failure in the same Dashboard without requesting LAN-only data", async () => {
  const status = { state: "configured", entry: "remote", username: "fixture", authenticated: true, localControl: false, loginRequired: true } as const
  const fetcher = vi.fn(async (_url: string) => ({ ok: false }))
  vi.stubGlobal("fetch", fetcher)
  render(<PanelAuthContext.Provider value={{ status, refresh: async () => status }}><MemoryRouter><SystemPage /></MemoryRouter></PanelAuthContext.Provider>)
  expect(await screen.findByRole("alert")).toBeTruthy()
  expect(fetcher.mock.calls.every(([url]) => url === "/api/v1/remote-panel/overview")).toBe(true)
})

it("keeps historical charts on the native LAN Dashboard without the local-network note", async () => {
  const fetcher = vi.fn(async (_url: string) => ({ ok: false }))
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter><SystemPage /></MemoryRouter>)
  expect(screen.getByRole("group", { name: "History window" })).toBeTruthy()
  expect(screen.queryByText(lanOnlyNote)).toBeNull()
  await waitFor(() => expect(fetcher).toHaveBeenCalled())
})
