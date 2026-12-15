import * as React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import ObservabilityPage from "@/app/observability/page"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}))
afterEach(() => vi.unstubAllGlobals())
import { parseObservabilitySnapshot } from "@/lib/observability-schema"

const time = "2026-11-07T03:00:00.000Z"
const missing = { state: "unavailable", value: null, observedAt: time }
const fixture = () => ({
  version: 1, mode: "read-only", observedAt: time,
  host: {
    version: 1, mode: "read-only", platform: "termux", observedAt: time,
    runtime: { nodeVersion: "v26.4.0", architecture: "arm64", systemUptimeSeconds: 1,
      totalMemoryMiB: 4096, freeMemoryMiB: 1024, storage: null },
    services: ["tunnel","ssh","mqtt","local-agent"].map((id) =>
      ({ id, label: id, ownership: "external", state: "unknown" })),
  },
  metrics: { cpuPercent: missing, batteryPercent: missing, network: missing },
  processes: { state: "unavailable", observedAt: time, partial: true, truncated: false, processes: [] },
  packages: { state: "unavailable", observedAt: time, installed: [], truncated: false,
    updates: { state: "unknown", candidates: [] } },
  diagnostics: { state: "unavailable", events: [] },
  history: [{ observedAt: time, cpuPercent: null, freeMemoryMiB: 1024 }],
  alerts: [],
})

describe("O1 observational-only API contract", () => {
  it("accepts explicit missing values without inventing zeros", () => {
    expect(parseObservabilitySnapshot(fixture()).metrics.cpuPercent.value).toBeNull()
  })
  it("rejects forged managed ownership, inconsistent missing state and secrets", () => {
    const bad = fixture()
    bad.host.services[0].ownership = "pockethost"
    expect(() => parseObservabilitySnapshot(bad)).toThrow()
    const other = fixture()
    other.metrics.cpuPercent = { state: "ok", value: null, observedAt: time }
    expect(() => parseObservabilitySnapshot(other)).toThrow()
    expect(() => parseObservabilitySnapshot({ ...fixture(), secret: "token" })).toThrow()
  })
  it("rejects unbounded lists and unjustified complete Android process view", () => {
    const bad = fixture()
    bad.processes.partial = false
    expect(() => parseObservabilitySnapshot(bad)).toThrow()
    expect(() => parseObservabilitySnapshot({ ...fixture(), history: Array(37).fill(fixture().history[0]) })).toThrow()
  })
})


describe("Monitoring process presentation", () => {
  it("shows a single process inventory, sortable values and expandable raw details", async () => {
    const data = fixture()
    const observed = { ...data, processes: { ...data.processes, state: "ok", processes: [
      { pid: 12, ppid: 1, startTicks: "20", cpuTicks: 30, rssMiB: 20, name: "python", ownership: "unverified" },
      { pid: 20, ppid: 1, startTicks: "40", cpuTicks: 50, rssMiB: 227, name: "MainThread", ownership: "self" },
    ] } }
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => observed })))
    const { container } = render(<MemoryRouter><ObservabilityPage /></MemoryRouter>)
    const workspace = screen.getByRole("navigation", { name: "Termux sections" })
    const assertFlatNavigation = () => {
      expect(workspace.nextElementSibling?.getAttribute("data-slot")).toBe("card")
      expect(workspace.closest('[data-slot="card"]')).toBeNull()
      expect(screen.getAllByRole("navigation")).toHaveLength(1)
      expect(within(workspace).getByRole("link", { name: "Processes" }).getAttribute("aria-current")).toBe("page")
      expect(within(workspace).getByRole("link", { name: "Runit" }).getAttribute("href")).toBe("/termux/diagnostics")
      expect(workspace.querySelectorAll('[aria-current="page"]')).toHaveLength(1)
      expect(screen.queryByRole("link", { name: "Diagnostics", exact: true })).toBeNull()
    }
    assertFlatNavigation()
    const loading = container.querySelector("[data-content-loading]")
    expect(loading?.textContent).toContain("Loading process diagnostics")
    expect(loading?.children).toHaveLength(2)
    const table = await screen.findByRole("table", { name: "Termux-visible process details" })
    expect(container.querySelector("[data-content-loading]")).toBeNull()
    assertFlatNavigation()
    expect(within(table).getAllByRole("row")[1].textContent).toContain("PocketHost panel")
    expect(screen.queryByText("Telemetry sources")).toBeNull()
    expect(screen.queryByRole("button", { name: "CPU ticks" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Sort by PID" }))
    expect(within(table).getAllByRole("row")[1].textContent).toContain("python")
    fireEvent.click(screen.getByRole("button", { name: "Process details for PID 12" }))
    expect(screen.getByText("CPU ticks (lifetime total)")).toBeTruthy()
    expect(screen.queryByText("Raw ticks are lifetime totals · service affiliation is not inferred from process names.")).toBeNull()
    expect(screen.getByText("Ownership unknown")).toBeTruthy()
    fireEvent.change(screen.getByRole("textbox", { name: "Filter processes" }), { target: { value: "PocketHost" } })
    expect(within(table).queryByText("python")).toBeNull()
  })
})

it("sorts sampled CPU and uptime without inventing missing measurements", async () => {
  const data = fixture()
  const observed = { ...data, processes: { ...data.processes, state: "ok", processes: [
    { pid: 12, ppid: 1, startTicks: "20", cpuTicks: 30, rssMiB: 20, name: "python", ownership: "unverified", cpuPercent: 150, uptimeSeconds: 100 },
    { pid: 20, ppid: 1, startTicks: "40", cpuTicks: 50, rssMiB: 227, name: "MainThread", ownership: "self", cpuPercent: 0, uptimeSeconds: 500 },
    { pid: 21, ppid: 1, startTicks: "41", cpuTicks: 10, rssMiB: 1, name: "unknown", ownership: "unverified", cpuPercent: null, uptimeSeconds: null },
  ] } }
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => observed })))
  render(<MemoryRouter><ObservabilityPage /></MemoryRouter>)
  const table = await screen.findByRole("table", { name: "Termux-visible process details" })
  fireEvent.click(screen.getByRole("button", { name: "Sort by CPU" }))
  expect(within(table).getAllByRole("row")[1].textContent).toContain("150.0%")
  fireEvent.click(screen.getByRole("button", { name: "Sort by CPU" }))
  expect(within(table).getAllByRole("row")[1].textContent).toContain("0.0%")
  expect(within(table).getAllByRole("row")[3].textContent).toContain("unknown")
  fireEvent.click(screen.getByRole("button", { name: "Sort by Uptime" }))
  expect(within(table).getAllByRole("row")[1].textContent).toContain("PocketHost panel")
  expect(within(table).getAllByRole("row")[3].textContent).toContain("—")
})
