import * as React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import ObservabilityPage from "@/app/observability/page"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title, onRefresh, refreshDisabled, composition }: {
    children: React.ReactNode; title?: string; onRefresh?: () => void; refreshDisabled?: boolean; composition?: string
  }) => <>
    {onRefresh && <header><button className="h-8" disabled={refreshDisabled} onClick={onRefresh}>Refresh</button></header>}
    <main data-composition={composition}>{title && <h1 className="sr-only">{title}</h1>}{children}</main>
  </>,
}))
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogContent: () => null,
  DialogHeader: () => null,
  DialogTitle: () => null,
  DialogDescription: () => null,
}))

const now = () => new Date().toISOString()
const reading = (state: "ok" | "unavailable") => state === "ok"
  ? { state: "ok", value: 60, observedAt: now() }
  : { state: "unavailable", value: null, observedAt: now() }
const sample = () => ({
  version: 1, mode: "read-only", observedAt: now(),
  host: {
    version: 1, mode: "read-only", platform: "termux", observedAt: now(),
    runtime: { nodeVersion: "v26.1.0", architecture: "arm64", systemUptimeSeconds: 4000,
      totalMemoryMiB: 8000, freeMemoryMiB: 3000,
      storage: { totalMiB: 1000, availableMiB: 500 } },
    services: ["tunnel", "ssh", "mqtt", "local-agent"].map(id =>
      ({ id, label: id, ownership: "external", state: "running" })),
  },
  metrics: {
    cpuPercent: reading("unavailable"),
    batteryPercent: reading("ok"),
    network: reading("unavailable"),
  },
  processes: {
    state: "ok", observedAt: now(), partial: true, truncated: false,
    processes: [
      { name: "node", pid: 220, ppid: 1, startTicks: "550", cpuTicks: 250, rssMiB: 12.5, ownership: "self" },
      { name: "python3", pid: 110, ppid: 1, startTicks: "250", cpuTicks: 550, rssMiB: 9, ownership: "unverified" },
    ],
  },
  packages: { state: "ok", observedAt: now(), installed: [{ ecosystem: "termux", name: "curl", version: "9.0" }],
    truncated: false, updates: { state: "unknown", candidates: [] } },
  diagnostics: {
    state: "ok", events: [{ timestamp: now(), instanceId: "owned-test", code: "sample-event" }],
  },
  history: [],
  alerts: ["CPU metric unavailable", "Network counters unavailable"],
})

afterEach(() => vi.unstubAllGlobals())

describe("Monitoring screen: diagnostic-only scope", () => {
  it("shows one process table without redundant sources, disconnected events or Dashboard clones", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url !== "/api/v1/observability?scope=monitoring") throw new Error("Unexpected route")
      return { ok: true, json: async () => sample() }
    })
    vi.stubGlobal("fetch", fetchMock)
    render(<MemoryRouter><ObservabilityPage /></MemoryRouter>)
    expect(await screen.findByRole("table", { name: "Termux-visible process details" })).toBeTruthy()
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/observability?scope=monitoring")
    expect(screen.getByRole("heading", { level: 1, name: "Termux process diagnostics" }).classList.contains("sr-only")).toBe(true)
    expect(screen.getByRole("main").getAttribute("data-composition")).toBe("standard")
    expect(screen.getAllByRole("button", { name: "Refresh", exact: true })).toHaveLength(1)
    expect(screen.getByRole("button", { name: "Refresh" }).closest("header")).toBeTruthy()
    expect(screen.queryByRole("link", { name: "Project logs" })).toBeNull()
    expect(screen.queryByText("Telemetry sources")).toBeNull()
    expect(screen.queryByText("Diagnostic events")).toBeNull()
    expect(screen.getByText("2 visible processes")).toBeTruthy()
    expect(screen.getByRole("table", { name: "Termux-visible process details" })).toBeTruthy()
    const table = screen.getByRole("table", { name: "Termux-visible process details" })
    expect(within(table).getAllByRole("row")[1]?.textContent).toContain("PocketHost panel")
    expect(table.textContent).not.toContain("Ownership unknown")
    expect(table.textContent).not.toContain("Observer process")
    for (const control of [screen.getByRole("button", { name: "Refresh" }), screen.getByRole("button", { name: "Process details for PID 110" })]) {
      expect(control.classList.contains("h-8")).toBe(true)
    }
    expect(screen.queryByText("CPU ticks (lifetime total)")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Process details for PID 110" }))
    expect(screen.getByText("CPU ticks (lifetime total)")).toBeTruthy()
    expect(screen.getByText("550", { selector: "dd" })).toBeTruthy()
    expect(screen.getByText("Ownership unknown")).toBeTruthy()
    expect(screen.queryByText("Available RAM")).toBeNull()
    expect(screen.queryByText("Free Termux storage")).toBeNull()
    expect(screen.queryByText("Installed packages")).toBeNull()
    expect(screen.queryByText("Service status")).toBeNull()
    expect(screen.queryByText("Termux process activity")).toBeNull()
    expect(screen.queryByText("Termux CPU counters")).toBeNull()
    expect(screen.queryByText("Termux battery")).toBeNull()
    expect(screen.queryByText("sample event")).toBeNull()
    expect(screen.queryByText("CPU metric unavailable")).toBeNull()
    expect(screen.queryByRole("link", { name: "Dashboard trends" })).toBeNull()
    expect(screen.queryByRole("link", { name: "Services & Processes" })).toBeNull()
    expect(screen.queryByRole("link", { name: "Packages & Software" })).toBeNull()
  })

  it("filters and sorts process details without claiming live CPU percentages", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => sample() })))
    render(<MemoryRouter><ObservabilityPage /></MemoryRouter>)
    const table = await screen.findByRole("table", { name: "Termux-visible process details" })
    let rows = within(table).getAllByRole("row")
    expect(rows[1]?.textContent).toContain("PocketHost panel")
    fireEvent.click(screen.getByRole("button", { name: "Sort by Process" }))
    rows = within(table).getAllByRole("row")
    expect(rows[1]?.textContent).toContain("PocketHost panel")
    fireEvent.click(screen.getByRole("button", { name: "Sort by PID" }))
    rows = within(table).getAllByRole("row")
    expect(rows[1]?.textContent).toContain("python3")
    fireEvent.click(screen.getByRole("button", { name: "Sort by RAM" }))
    rows = within(table).getAllByRole("row")
    expect(rows[1]?.textContent).toContain("PocketHost panel")
    fireEvent.change(screen.getByRole("textbox", { name: "Filter processes" }), { target: { value: "python" } })
    expect(within(table).getAllByRole("row")).toHaveLength(2)
    expect(table.textContent).toContain("python3")
    expect(table.textContent).not.toContain("PocketHost panel")
    expect(screen.getByText("1 of 2 visible")).toBeTruthy()
  })

  it("keeps permission failures and missing process inventory explicitly unavailable", async () => {
    const fixture = sample()
    fixture.processes.state = "permission-denied"
    fixture.processes.processes = []
    fixture.diagnostics.state = "unavailable"
    fixture.diagnostics.events = []
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => fixture })))
    render(<MemoryRouter><ObservabilityPage /></MemoryRouter>)
    expect(await screen.findByText("Process list unavailable")).toBeTruthy()
    expect(screen.queryByRole("table")).toBeNull()
    expect(screen.getByText(/no zero-process assumption/)).toBeTruthy()
    expect(screen.queryByText("Host diagnostic event stream is not connected yet.")).toBeNull()
    expect(screen.queryByRole("link", { name: "Project logs" })).toBeNull()
    expect(screen.queryByText("Diagnostic events")).toBeNull()
  })

  it("marks a missing or unsafe process name Unknown without inventing an executable", async () => {
    const fixture = sample()
    fixture.processes.processes[1]!.name = null
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => fixture })))
    render(<MemoryRouter><ObservabilityPage /></MemoryRouter>)
    const table = await screen.findByRole("table", { name: "Termux-visible process details" })
    expect(within(table).getByText("Unknown process")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Process details for PID 110" })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Process details for PID 110" }))
    expect(within(table).getByText("Observed name").nextElementSibling?.textContent).toBe("Unavailable")
    expect(within(table).getByText("Uptime", { selector: "dt" }).nextElementSibling?.textContent).toBe("Unavailable")
  })

  it("shows a real endpoint failure instead of fake empty monitoring", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false })))
    render(<MemoryRouter><ObservabilityPage /></MemoryRouter>)
    const feedback = await screen.findByText("Termux diagnostics unavailable.")
    const workspace = screen.getByRole("navigation", { name: "Termux sections" })
    expect(screen.getAllByRole("navigation")).toHaveLength(1)
    expect(workspace.nextElementSibling).toBe(feedback.closest('[data-slot="card"]'))
    expect(within(workspace).getByRole("link", { name: "Processes" }).getAttribute("aria-current")).toBe("page")
    expect(screen.queryByRole("link", { name: "Diagnostics", exact: true })).toBeNull()
    expect(feedback.getAttribute("role")).toBe("status")
    expect(feedback.classList.contains("text-destructive")).toBe(false)
    expect(screen.queryByRole("table")).toBeNull()
    expect(screen.queryByText("No diagnostic snapshot available.")).toBeNull()
  })
})
