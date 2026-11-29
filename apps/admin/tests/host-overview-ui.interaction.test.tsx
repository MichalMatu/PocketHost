import * as React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { navGroups } from "@/config/navigation"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title, onRefresh, refreshDisabled, composition }: {
    children: React.ReactNode; title?: string; onRefresh?: () => void; refreshDisabled?: boolean; composition?: string
  }) => <>
    {onRefresh && <header><button className="h-8" disabled={refreshDisabled} onClick={onRefresh}>Refresh</button></header>}
    <main data-composition={composition}>{title && <h1 className="sr-only">{title}</h1>}{children}</main>
  </>,
}))
import HostOverview from "@/app/host/page"

const snapshot = {
  version: 1, mode: "read-only", platform: "termux",
  observedAt: "2026-11-11T10:00:00.000Z",
  runtime: { nodeVersion: "v26.4.0", architecture: "arm64",
    systemUptimeSeconds: 8000, freeMemoryMiB: 2000,
    totalMemoryMiB: 6000, storage: { totalMiB: 7000, availableMiB: 4000 } },
  services: ["tunnel", "ssh", "mqtt", "local-agent"].map(
    id => ({ id, label: id, ownership: "external", state: "running" }),
  ),
}
afterEach(() => vi.unstubAllGlobals())

describe("Host Overview stable and minimal UI", () => {
  it("keeps Host Inventory once in Overview and Static websites in Hosting", () => {
    const overview = navGroups.find(group => group.label === "Overview")
    const hosting = navGroups.find(group => group.label === "Hosting")
    expect(overview?.items.some(item => item.url === "/host")).toBe(true)
    expect(hosting?.items.map(item => item.url)).toEqual([
      "/hosting", "/hosting/new", "/sites", "/projects", "/deployments",
    ])
    expect(hosting?.items.some(item => item.url === "/host")).toBe(false)
    expect(navGroups.flatMap(group => group.items).filter(item => item.url === "/host")).toHaveLength(1)
  })

  it("reserves four cards and service list before data rather than showing a page-jumping message", async () => {
    let deliver: ((value: unknown) => void) | undefined
    const calls = vi.fn(async () => ({
      ok: true, json: () => new Promise(resolve => { deliver = resolve }),
    }))
    vi.stubGlobal("fetch", calls)
    render(<HostOverview />)
    expect(screen.getByRole("heading", { level: 1, name: "Host inventory" }).classList.contains("sr-only")).toBe(true)
    expect(screen.getByRole("main").getAttribute("data-composition")).toBe("standard")
    expect(screen.getAllByRole("button", { name: "Refresh", exact: true })).toHaveLength(1)
    expect(screen.getByRole("button", { name: "Refresh" }).closest("header")).toBeTruthy()
    const summaries = screen.getByTestId("host-summary")
    expect(summaries.children).toHaveLength(4)
    expect(summaries.getAttribute("aria-busy")).toBe("true")
    expect(summaries.querySelectorAll(".animate-pulse").length).toBeGreaterThanOrEqual(4)
    const services = screen.getByTestId("host-services")
    expect(services.getAttribute("aria-busy")).toBe("true")
    expect(services.querySelectorAll(".animate-pulse").length).toBeGreaterThanOrEqual(6)
    expect(screen.queryByText(/Reading Termux status/)).toBeNull()
    await waitFor(() => expect(deliver).toBeTypeOf("function"))
    deliver?.(snapshot)
    expect(await screen.findByText("v26.4.0")).toBeTruthy()
    expect(screen.getByTestId("host-summary")).toBe(summaries)
    expect(screen.getByTestId("host-services")).toBe(services)
    expect(screen.getByText("4 observed services")).toBeTruthy()
    expect(screen.queryByText(/External services are never controlled/)).toBeNull()
    expect(calls).toHaveBeenCalledTimes(1)
  })

  it("retains the last known cards and service rows during Refresh and on read errors", async () => {
    let round = 0
    let finish: ((data: unknown) => void) | undefined
    const calls = vi.fn(async () => {
      round++
      if (round === 1) return { ok: true, json: async () => snapshot }
      return { ok: true, json: () => new Promise(resolve => { finish = resolve }) }
    })
    vi.stubGlobal("fetch", calls)
    render(<HostOverview />)
    const oldValue = await screen.findByText("v26.4.0")
    const oldService = screen.getByText("tunnel")
    const refresh = screen.getByRole("button", { name: "Refresh" })
    expect(refresh.classList.contains("h-8")).toBe(true)
    fireEvent.click(refresh)
    await waitFor(() => expect(round).toBe(2))
    expect(screen.getByText("v26.4.0")).toBe(oldValue)
    expect(screen.getByText("tunnel")).toBe(oldService)
    expect(screen.getByTestId("host-summary").getAttribute("aria-busy")).toBe("false")
    finish?.({ ...snapshot, runtime: { ...snapshot.runtime, nodeVersion: "v26.5.0" } })
    expect(await screen.findByText("v26.5.0")).toBeTruthy()
    expect(calls).toHaveBeenCalledTimes(2)
  })
})
