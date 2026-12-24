import * as React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import SystemPage from "@/app/termux/system-page"
import { useSystemData } from "@/app/termux/system-data"
import { PanelAuthContext } from "@/app/security/panel-auth-client"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title, onRefresh, refreshDisabled, composition }: {
    children: React.ReactNode; title?: string; onRefresh?: () => void; refreshDisabled?: boolean; composition?: string
  }) => <>
    {onRefresh && <header><button className="h-8" disabled={refreshDisabled} onClick={onRefresh}>Refresh</button></header>}
    <main data-composition={composition}>{title && <h1 className="sr-only">{title}</h1>}{children}</main>
  </>,
}))
vi.mock("@/components/ui/chart", () => ({
  ChartContainer: ({ children }: { children: React.ReactNode }) => <div data-testid="live-chart">{children}</div>,
  ChartTooltip: () => null,
  ChartTooltipContent: () => null,
}))
vi.mock("recharts", () => ({
  AreaChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  LineChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CartesianGrid: () => null,
  XAxis: ({ dataKey, type, scale }: { dataKey: string; type: string; scale: string }) =>
    <span data-testid="history-time-axis" data-key={dataKey} data-type={type} data-scale={scale} />,
  YAxis: () => null,
  Area: ({ dataKey, stroke, fill, dot, activeDot, connectNulls, isAnimationActive }: {
    dataKey: string
    stroke: string
    fill: string
    dot: boolean
    activeDot: boolean
    connectNulls: boolean
    isAnimationActive: boolean
  }) => <span data-testid={`chart-area-${dataKey}`} data-stroke={stroke}
    data-fill={fill} data-dot={String(dot)} data-active-dot={String(activeDot)}
    data-connect-nulls={String(connectNulls)} data-animation={String(isAnimationActive)} />,
  Line: () => null,
}))

const hostFixture = {
  version: 1, mode: "read-only", platform: "termux",
  observedAt: "2026-11-10T09:00:00.000Z",
  runtime: {
    nodeVersion: "v26.13.0", architecture: "arm64", systemUptimeSeconds: 1234,
    totalMemoryMiB: 4096, freeMemoryMiB: 2048,
    storage: { totalMiB: 150000, availableMiB: 120093 },
  },
  services: ["tunnel", "ssh", "mqtt", "local-agent"].map(id => ({
    id, label: id, ownership: "external", state: "running",
  })),
}

const bridgeFixture = () => ({
  version: 1, source: "android-companion", connected: true, authorized: true,
  mode: "adb", observedAt: new Date().toISOString(), uid: 2000,
  cpuPercent: 22.5, visibleProcesses: 550, capabilities: [],
  network: { source: "android-trafficstats", scope: "all-interfaces-since-boot",
    observedAt: new Date().toISOString(), rxBytes: 50000, txBytes: 18000 },
})

const internetFixture = () => ({
  version: 1, source: "termux", method: "tcp-handshake",
  target: "1.1.1.1:443", observedAt: new Date().toISOString(),
  state: "reachable", latencyMs: 14.2,
})

const historyFixture = () => ({
  version: 1, source: "pockethost-collector", state: "ok",
  intervalSeconds: 60, retentionHours: 24,
  samples: [
    {
      observedAt: new Date(Date.now() - 180000).toISOString(),
      cpu: 19, ram: 66, internetMs: 28, internetFailed: false,
      bridgeMs: 12, bridgeOnline: true, servicesRunning: 4,
      servicesTotal: 4, storageAvailableMiB: 12000, systemUptimeSeconds: 200,
    },
  ],
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe("PocketHost real-data dashboard", () => {
  it.each([true, false])("uses the native snapshot and distinguishes a denied protected read (admitted: %s)", async (admitted) => {
    const status = { state: "configured", entry: "remote", username: "fixture", authenticated: true, localControl: false, loginRequired: true } as const
    const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: admitted && _url === "/api/v1/host/snapshot",
      json: async () => ({ ...hostFixture, runtime: { ...hostFixture.runtime, storage: null }, services: [], serviceCounts: { running: 1, stopped: 1, unknown: 1 } }),
    }))
    vi.stubGlobal("fetch", fetcher)
    render(<PanelAuthContext.Provider value={{ status, refresh: async () => status }}><MemoryRouter><SystemPage /></MemoryRouter></PanelAuthContext.Provider>)
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeTruthy()
    await waitFor(() => expect(fetcher).toHaveBeenCalledWith("/api/v1/host/snapshot", expect.objectContaining({ credentials: "same-origin", cache: "no-store" })))
    if (admitted) {
      const metrics = within(screen.getByTestId("system-metrics"))
      expect(await metrics.findByText("2.0 GiB")).toBeTruthy()
      expect(metrics.getByText("1 / 3")).toBeTruthy()
      expect(metrics.getByText("Uptime")).toBeTruthy()
    } else {
      expect(await screen.findByText("Termux measurements unavailable.")).toBeTruthy()
      expect(screen.queryByText("2.0 GiB")).toBeNull()
    }
  })

  it.each([
    [{ running: 1, stopped: 1, unknown: 1 }, "1 / 3"],
    [{ running: 0, stopped: 0, unknown: 0 }, "0 / 0"],
  ] as const)("shows aggregate service counts without requiring the LAN inventory", async (serviceCounts, label) => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("/api/v1/host/snapshot") ? {
      ok: true,
      json: async () => ({
        ...hostFixture,
        runtime: { ...hostFixture.runtime, storage: null },
        services: [],
        serviceCounts,
      }),
    } : { ok: false }))
    render(<MemoryRouter><SystemPage /></MemoryRouter>)
    const metrics = await screen.findByTestId("system-metrics")
    expect(await within(metrics).findByText(label)).toBeTruthy()
    expect(within(metrics).getByText("Free RAM")).toBeTruthy()
    expect(within(metrics).queryByText("Free storage")).toBeNull()
    if (serviceCounts.unknown) {
      expect(within(metrics).getByText("1 stopped · Some states unknown")).toBeTruthy()
    } else {
      expect(within(metrics).queryByText(/stopped|Some states unknown/)).toBeNull()
    }
  })

  it("shows only live Termux and authorized Android metrics, never demo runtime or module tiles", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url.includes("shizuku") ? bridgeFixture() :
        url.includes("internet-connectivity") ? internetFixture() :
        url.includes("dashboard/history") ? historyFixture() : hostFixture,
    })))
    render(<MemoryRouter><SystemPage /></MemoryRouter>)
    expect(screen.getByRole("heading", { level: 1, name: "Dashboard" }).classList.contains("sr-only")).toBe(true)
    expect(screen.getByRole("main").getAttribute("data-composition")).toBe("standard")
    expect(screen.getAllByRole("button", { name: "Refresh", exact: true })).toHaveLength(1)
    expect(screen.getByRole("button", { name: "Refresh" }).closest("header")).toBeTruthy()
    expect(screen.getByRole("group", { name: "History window" }).closest('[data-slot="card"]')).toBeTruthy()
    expect(screen.getByRole("button", { name: "1 hour" }).getAttribute("aria-pressed")).toBe("true")
    const metrics = screen.getByTestId("system-metrics")
    expect(within(metrics).getAllByLabelText("Loading")).toHaveLength(4)
    expect([...metrics.classList]).toEqual(expect.arrayContaining(["grid", "grid-cols-2", "md:grid-cols-3", "xl:grid-cols-4"]))
    await within(metrics).findByText("22.5%")
    expect(within(metrics).getByText("2.0 GiB")).toBeTruthy()
    expect(within(metrics).getByText("117.3 GiB")).toBeTruthy()
    expect(within(metrics).getByText("4 / 4")).toBeTruthy()
    expect(screen.getByText("Live system resources")).toBeTruthy()
    expect(screen.getByText("Recent system events")).toBeTruthy()
    expect(screen.getByText("Power & storage")).toBeTruthy()
    expect(screen.getByText("Uptime")).toBeTruthy()
    expect(screen.getByRole("button", { name: "24 hours" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "7 days" })).toBeTruthy()
    expect(screen.getByText("7-day history is hourly")).toBeTruthy()
    await screen.findByText("Collector: stale")
    expect(screen.getByText("Internet latency")).toBeTruthy()
    expect(screen.getByText(/TCP endpoint reachable/)).toBeTruthy()
    for (const [metric, fill] of [
      ["cpu", "pockethost-cpu-fill"],
      ["ram", "pockethost-ram-fill"],
      ["internetMs", "pockethost-tcp-fill"],
      ["bridgeMs", "pockethost-bridge-fill"],
      ["batteryPercent", "pockethost-power-fill"],
      ["networkRxMbps", "pockethost-traffic-fill"],
    ]) {
      const area = screen.getByTestId(`chart-area-${metric}`)
      expect(area.getAttribute("data-stroke")).toBe(`var(--color-${metric})`)
      expect(area.getAttribute("data-fill")).toBe(`url(#${fill})`)
      expect(area.getAttribute("data-dot")).toBe("false")
      expect(area.getAttribute("data-active-dot")).toBe("false")
      expect(area.getAttribute("data-animation")).toBe("false")
    }
    expect(screen.getByText(/Median .* · peak .* ms/)).toBeTruthy()
    expect(screen.getByText(/0 unavailable/)).toBeTruthy()
    expect(screen.getByText("Android Bridge connectivity")).toBeTruthy()
    expect(screen.getByText("Android network · RX / TX")).toBeTruthy()
    expect(screen.getByTestId("traffic-chart-slot").className).toContain("h-[190px]")
    expect(screen.getByText("Connected · authorized")).toBeTruthy()
    expect(within(metrics).getByText("Companion + Shizuku")).toBeTruthy()
    expect(screen.queryByText("Monitoring status")).toBeNull()
    expect(screen.queryByText("Node runtime")).toBeNull()
    expect(screen.queryByText("v26.13.0")).toBeNull()
    expect(screen.queryByText("File Manager")).toBeNull()
    expect(screen.queryByText("Packages")).toBeNull()
    expect(screen.getAllByTestId("live-chart")).toHaveLength(5)
    for (const axis of screen.getAllByTestId("history-time-axis")) {
      expect(axis.getAttribute("data-key")).toBe("timestamp")
      expect(axis.getAttribute("data-type")).toBe("number")
      expect(axis.getAttribute("data-scale")).toBe("time")
    }
    expect(screen.getByTestId("resources-chart-slot").className).toContain("h-[260px]")
    expect(screen.getByTestId("internet-chart-slot").className).toContain("h-[190px]")
    expect(screen.getByTestId("bridge-chart-slot").className).toContain("h-[190px]")
    expect(screen.getByTestId("power-chart-slot").className).toContain("h-[190px]")
  })

  it("shows meaningful recent events before applying the seven-item limit", async () => {
    const now = Date.now()
    const older = new Date(now - 2 * 86400000)
    const actual = [
      { observedAt: older.toISOString(), code: "battery-low", service: null },
      ...Array.from({ length: 5 }, (_, i) => ({
        observedAt: new Date(now - (10 - i) * 60000).toISOString(),
        code: "owned-backup-created", service: null,
      })),
      { observedAt: new Date(now - 4 * 60000).toISOString(), code: "service-restored", service: "ssh" },
    ]
    const noise = Array.from({ length: 8 }, (_, i) => ({
      observedAt: new Date(now - (8 - i) * 1000).toISOString(),
      code: "collector-started", service: null,
    }))
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url.includes("shizuku") ? bridgeFixture() :
        url.includes("internet-connectivity") ? internetFixture() :
        url.includes("dashboard/history") ? { ...historyFixture(), events: [...actual, ...noise] } : hostFixture,
    })))
    render(<MemoryRouter><SystemPage /></MemoryRouter>)
    const list = await screen.findByRole("list", { name: "Recent system events" })
    expect(within(list).getAllByRole("listitem")).toHaveLength(7)
    expect(within(list).getByText("Service available again · SSH")).toBeTruthy()
    expect(within(list).getByText("Low battery")).toBeTruthy()
    expect(within(list).queryByText(/collector started/i)).toBeNull()
    expect(within(list).getByText(older.toLocaleString(undefined, {
      month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
    })).getAttribute("datetime")).toBe(older.toISOString())
  })

  it("omits unavailable optional CPU and device cards without inventing zeros", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url.includes("shizuku")
        ? { ...bridgeFixture(), authorized: false, connected: false, mode: "none", cpuPercent: null, visibleProcesses: null, uid: null }
        : url.includes("internet-connectivity") ? internetFixture() :
          url.includes("dashboard/history") ? historyFixture() : hostFixture,
    })))
    render(<MemoryRouter><SystemPage /></MemoryRouter>)
    const metrics = screen.getByTestId("system-metrics")
    await within(metrics).findByText("4 / 4")
    expect(within(metrics).queryByText("Android CPU")).toBeNull()
    expect(within(metrics).queryByText("Unavailable")).toBeNull()
    expect(screen.queryByText("Battery")).toBeNull()
    expect(screen.queryByText("DNS")).toBeNull()
    expect(within(metrics).getByText("Uptime")).toBeTruthy()
    expect(metrics.className).toContain("grid-cols-2")
    expect(within(metrics).queryByText("Since device boot")).toBeNull()
    expect(screen.queryByText("Monitoring status")).toBeNull()
    expect(screen.queryByRole("link", { name: "Android & Shizuku settings" })).toBeNull()
    expect(screen.queryByText("Android Bridge connectivity")).toBeNull()
    expect(screen.queryByText("0.0%")).toBeNull()
    expect(screen.getAllByTestId("live-chart")).toHaveLength(3)
    expect(screen.queryByTestId("chart-area-cpu")).toBeNull()
    expect(screen.queryByTestId("traffic-chart-slot")).toBeNull()
    for (const axis of screen.getAllByTestId("history-time-axis")) {
      expect(axis.getAttribute("data-key")).toBe("timestamp")
      expect(axis.getAttribute("data-type")).toBe("number")
      expect(axis.getAttribute("data-scale")).toBe("time")
    }
  })

  it("reports genuine API and bridge unavailability without fabricated samples", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false })))
    render(<MemoryRouter><SystemPage /></MemoryRouter>)
    await screen.findByText("Termux measurements unavailable.")
    expect(screen.queryByTestId("system-metrics")).toBeNull()
    expect(screen.queryByTestId("device-status")).toBeNull()
    expect(screen.getByText("No successful Internet TCP connection measured yet.")).toBeTruthy()
    await screen.findByText(/1 unavailable/)
    expect(screen.getByText(/0 failures/)).toBeTruthy()
    await screen.findByText(/Saved history unavailable/)
    expect(screen.getAllByTestId("live-chart")).toHaveLength(3)
    for (const axis of screen.getAllByTestId("history-time-axis")) {
      expect(axis.getAttribute("data-key")).toBe("timestamp")
      expect(axis.getAttribute("data-type")).toBe("number")
      expect(axis.getAttribute("data-scale")).toBe("time")
    }
    expect(screen.getByTestId("resources-chart-slot").className).toContain("h-[260px]")
    expect(screen.getByTestId("internet-chart-slot").className).toContain("h-[190px]")
    expect(screen.queryByTestId("bridge-chart-slot")).toBeNull()
    expect(screen.getByTestId("power-chart-slot").className).toContain("h-[190px]")
  })
})

it("retains zero-valued measurements and visible cards while a refresh is pending", async () => {
  let pending = false
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (pending) return await new Promise(() => {})
    return { ok: true, json: async () => url.includes("shizuku")
      ? { ...bridgeFixture(), cpuPercent: 0 }
      : url.includes("internet-connectivity") ? internetFixture()
      : url.includes("dashboard/history") ? historyFixture() : hostFixture }
  }))
  render(<MemoryRouter><SystemPage /></MemoryRouter>)
  const metrics = screen.getByTestId("system-metrics")
  await within(metrics).findByText("0.0%")
  await waitFor(() => expect((screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement).disabled).toBe(false))
  pending = true
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
  expect(within(metrics).getByText("0.0%")).toBeTruthy()
  expect(within(metrics).queryByLabelText("Loading")).toBeNull()
})

it("renders Termux metrics while an optional Companion read remains pending", async () => {
  let completeBridge!: (response: { ok: boolean }) => void
  const pendingBridge = new Promise<{ ok: boolean }>(resolve => { completeBridge = resolve })
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.includes("shizuku")) return pendingBridge
    return { ok: true, json: async () => url.includes("internet-connectivity") ? internetFixture()
      : url.includes("dashboard/history") ? historyFixture() : hostFixture }
  }))
  render(<MemoryRouter><SystemPage /></MemoryRouter>)
  const metrics = screen.getByTestId("system-metrics")
  await within(metrics).findByText("4 / 4")
  expect(within(metrics).getByText("Free RAM")).toBeTruthy()
  expect(within(metrics).queryByText("Android CPU")).toBeNull()
  expect(within(metrics).queryByLabelText("Loading")).toBeNull()
  await act(async () => { completeBridge({ ok: false }) })
  expect(within(metrics).getByText("4 / 4")).toBeTruthy()
})

it("backs off an unavailable Companion and refreshes collector history independently", async () => {
  vi.useFakeTimers()
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible")
  const fetcher = vi.fn(async (url: string) => url.includes("shizuku")
    ? { ok: false, status: 503 }
    : { ok: true, json: async () => url.includes("internet-connectivity") ? internetFixture()
      : url.includes("dashboard/history") ? historyFixture() : hostFixture })
  vi.stubGlobal("fetch", fetcher)
  const { result, unmount } = renderHook(() => useSystemData())
  const calls = (part: string) => fetcher.mock.calls.filter(([url]) => url.includes(part)).length
  try {
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(result.current.host).not.toBeNull()
    expect(calls("shizuku/status")).toBe(1)
    expect(calls("dashboard/history")).toBe(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(45_000) })
    expect(calls("host/snapshot")).toBe(4)
    expect(calls("shizuku/status")).toBe(1)
    expect(calls("dashboard/history")).toBe(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
    expect(calls("shizuku/status")).toBe(2)
    expect(calls("dashboard/history")).toBe(2)
    expect(result.current.host).not.toBeNull()
  } finally {
    unmount()
    visibility.mockRestore()
  }
})
