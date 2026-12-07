import * as React from "react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, onRefresh, refreshDisabled }: { children: React.ReactNode; onRefresh?: () => void; refreshDisabled?: boolean }) => <main>
    {onRefresh && <header><button aria-label="Refresh" disabled={refreshDisabled} onClick={onRefresh}>Refresh</button></header>}
    {children}
  </main>,
}))

import NetworkAccessPage from "@/app/settings/network/page"

afterEach(() => vi.unstubAllGlobals())

const live = {
  version: 1, mode: "auto", enabled: true, bind: "192.168.0.16",
  interfaces: [{ name: "wlan0", address: "192.168.0.16" }],
  adminUrl: "http://192.168.0.16:18878/", siteUrl: null,
}
const stale = {
  ...live, mode: "manual", enabled: false, bind: null, adminUrl: null,
}

describe("Network Access manual refresh", () => {
  it("shows only the working admin destination and keeps static hosting addresses in Hosting", async () => {
    const siteUrl = "http://192.168.0.16:18879/"
    const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
      void url
      void options
      return { ok: true, json: async () => ({ ...live, siteUrl }) }
    })
    vi.stubGlobal("fetch", fetcher)
    render(<MemoryRouter><NetworkAccessPage /></MemoryRouter>)

    expect(screen.getByRole("navigation", { name: "Settings sections" }).querySelector('[aria-current="page"]')?.getAttribute("href")).toBe("/settings/network")
    const link = await screen.findByRole("link", { name: live.adminUrl })
    expect(link.getAttribute("href")).toBe(live.adminUrl)
    expect(link.getAttribute("target")).toBe("_blank")
    expect(link.getAttribute("rel")).toBe("noreferrer")
    expect(link.classList.contains("h-9")).toBe(true)
    expect(screen.queryByRole("link", { name: siteUrl })).toBeNull()
    expect(screen.queryByText("Demo:")).toBeNull()
    expect(screen.getByText("Static site addresses are available in Hosting.")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Enable Home LAN" })).toBeNull()
    expect(screen.getByRole("button", { name: "Disable Home LAN" })).toBeTruthy()
    expect(fetcher.mock.calls.every(call => (call[1]?.method ?? "GET") === "GET")).toBe(true)
  })

  it("discards a superseded LAN snapshot even if its transport ignores abort", async () => {
    type Reply = { ok: boolean; json: () => Promise<unknown> }
    const replies: Array<(response: Reply) => void> = []
    const fetcher = vi.fn((url: string, options?: RequestInit) => {
      void url
      void options
      return new Promise<Reply>(resolve => { replies.push(resolve) })
    })
    vi.stubGlobal("fetch", fetcher)
    render(<MemoryRouter><NetworkAccessPage /></MemoryRouter>)

    const initialField = screen.getByRole("combobox", { name: "Phone Wi-Fi address" }) as HTMLSelectElement
    expect(initialField.disabled).toBe(true)
    expect(screen.getByRole("button", { name: "Enable Home LAN" }).hasAttribute("disabled")).toBe(true)
    expect(screen.queryByRole("button", { name: "Disable Home LAN" })).toBeNull()
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2))
    expect(fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)

    await act(async () => { replies[1]({ ok: true, json: async () => live }) })
    expect(screen.getByText("Home LAN enabled")).toBeTruthy()
    expect(screen.getByRole("combobox", { name: "Phone Wi-Fi address" })).toBe(initialField)
    expect(screen.getByRole("button", { name: "Disable Home LAN" }).hasAttribute("disabled")).toBe(false)

    await act(async () => { replies[0]({ ok: true, json: async () => stale }) })
    expect(screen.getByText("Home LAN enabled")).toBeTruthy()
    expect(screen.queryByText("Managed gateway off")).toBeNull()
    expect(fetcher.mock.calls.every(call => (call[1]?.method ?? "GET") === "GET")).toBe(true)
  })
})

it("keeps LAN controls mounted but locked during refresh and a failed read", async () => {
  type Reply = { ok: boolean; json: () => Promise<unknown> }
  let finish!: (value: Reply) => void
  let count = 0
  const fetcher = vi.fn(async (_url: string, options?: RequestInit): Promise<Reply> => {
    expect(options?.method ?? "GET").toBe("GET")
    if (++count === 1) return { ok: true, json: async () => live }
    return new Promise(resolve => { finish = resolve })
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter><NetworkAccessPage /></MemoryRouter>)
  const field = screen.getByRole("combobox", { name: "Phone Wi-Fi address" })
  const enable = screen.getByRole("button", { name: "Enable Home LAN" }) as HTMLButtonElement
  expect(enable.disabled).toBe(true)
  const disable = await screen.findByRole("button", { name: "Disable Home LAN" }) as HTMLButtonElement
  await waitFor(() => expect(disable.disabled).toBe(false))
  expect(disable).toBe(enable)
  expect(screen.getByRole("combobox", { name: "Phone Wi-Fi address" })).toBe(field)
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2))
  expect(screen.getByRole("combobox", { name: "Phone Wi-Fi address" })).toBe(field)
  expect(disable.disabled).toBe(true)
  await act(async () => { finish({ ok: false, json: async () => ({}) }) })
  const feedback = await screen.findByText("LAN settings unavailable. Last sample shown; controls locked.")
  expect(feedback.getAttribute("role")).toBe("status")
  expect(feedback.classList.contains("text-destructive")).toBe(false)
  expect(disable.disabled).toBe(true)
  fireEvent.click(disable)
  expect(fetcher).toHaveBeenCalledTimes(2)
})
