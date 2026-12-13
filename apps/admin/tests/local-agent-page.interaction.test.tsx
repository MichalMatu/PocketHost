import * as React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import userEvent from "@testing-library/user-event"
import LocalAgentPage from "@/app/local-agent/page"
import { formatAgentDuration } from "@/lib/local-agent-time"
import { localAgentLogSchema } from "@/lib/local-agent-logs-schema"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, onRefresh, refreshDisabled }: { children: React.ReactNode; onRefresh?: () => void; refreshDisabled?: boolean }) => <main>
    {onRefresh && <header><button aria-label="Refresh" className="min-h-10 min-w-10" disabled={refreshDisabled} onClick={onRefresh}>Refresh</button></header>}
    {children}
  </main>,
}))
const controlPlane = {
  version: 1, mode: "read-only", observedAt: "2026-11-20T12:00:00.000Z",
  localAgent: {
    runit: { state: "running", uptimeSeconds: 589815, error: null },
    intake: "stop-absent", claims: 383, spooled: 383,
    unspooledClaims: 0, orphanSpools: 0, lastResult: "done",
    lastResultAt: "2026-11-20T11:55:00.000Z", publication: "not-checked",
  },
  pocketHost: {
    runit: { state: "running", uptimeSeconds: 100, error: null },
    watch: { state: "running", uptimeSeconds: 100, error: null },
    owner: { state: "unverified", pid: null, startTicks: null,
      markerSha: null, gatewaySha: null, markerAgreement: "unverified",
      checkoutSha: null, checkoutClean: null, revision: "unverified",
      revisionEvidence: { state: "unavailable", changedFiles: null, areas: null },
      reason: "unavailable",
    },
    updateReadiness: "hold-manual-review", restart: "blocked",
  },
  notice: "no-lifecycle-authority",
}
const logs = {
  version: 1, mode: "read-only", observedAt: "2026-11-20T12:00:00.000Z",
  source: "private-runit-svlogd", state: "ok",
  events: [{ kind: "budget", message: "Task stopped by execution budget",
    timestamp: "2026-11-20T11:59:00.000Z" }],
  lines: [
    { kind: "budget", text: "Task stopped by execution budget",
      timestamp: "2026-11-20T11:59:00.000Z" },
    { kind: "service", text: "exec finished · exit=0 · 3.2s · sha256=0123456789abcdef",
      timestamp: "2026-11-20T11:59:04.000Z" },
    { kind: "other", text: "Agent log entry (private or unsupported detail hidden)",
      timestamp: null },
    { kind: "task", text: "Task started · ref=012345abcdef",
      timestamp: "2026-11-20T12:00:00.000Z" },
  ],
  unclassifiedLines: 79, truncated: true,
  notice: "sanitized-log-tail-no-lifecycle-authority",
}
const setup = {
  state: "not-prepared", version: null, sourceSha: null, service: "unverified",
  binding: null,
  legacyBinding: { repository: "fixture/private-transport", branch: "agent-control",
    hostId: "fixture-host", installationId: "fixture-installation" }, retention: null,
}
const rawEntry = "2026-11-20_15:00:00.123456 [CMD] TOKEN=exact-secret command=echo raw\n"
function mockFetch() {
  return vi.fn(async (url: string) => url.includes("mode=local-agent-raw-log")
    ? {
      ok: true,
      headers: new Headers({
        "X-Agent-Log-Cursor": "12:345:79",
        "X-Agent-Log-Reset": "0",
        "X-Agent-Log-More": "0",
      }),
      arrayBuffer: async () => new TextEncoder().encode(rawEntry).buffer,
    } : {
      ok: true,
      json: async () => url.includes("mode=control-plane-diagnostics") ? controlPlane : url.includes("mode=local-agent-setup") ? setup : logs,
    })
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe("Local Agent read-only overview", () => {
  it("loads the API tab alone, refreshes only its capabilities and retains one navigation", async () => {
    const capabilities = { version: 1, loginRequired: false, transport: "local-http", actions: ["package-preview"], path: "/api/v1/termux-admin", headers: {} }
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toContain("mode=agent-capabilities")
      expect(init?.method ?? "GET").toBe("GET")
      return { ok: true, json: async () => capabilities }
    })
    vi.stubGlobal("fetch", fetcher)
    render(<MemoryRouter initialEntries={["/local-agent?tab=api"]}><LocalAgentPage /></MemoryRouter>)
    expect(screen.getByRole("tabpanel").querySelector("[data-content-loading]")).toBeTruthy()
    expect(await screen.findByText(/Registered actions: package-preview/)).toBeTruthy()
    await waitFor(() => expect(screen.getByRole("tabpanel").querySelector("[data-content-loading]")).toBeNull())
    expect(screen.getAllByRole("tablist", { name: "Local Agent sections" })).toHaveLength(1)
    expect(screen.queryByRole("button", { name: "Pause log updates" })).toBeNull()
    await userEvent.setup().click(screen.getByRole("button", { name: "Refresh" }))
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2))
  })

  it("reserves one title line on initial load and retains verified metric values during refresh", async () => {
    let finish!: (value: { ok: boolean; json: () => Promise<typeof controlPlane> }) => void
    let pending = new Promise<{ ok: boolean; json: () => Promise<typeof controlPlane> }>(resolve => { finish = resolve })
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url.includes("mode=control-plane-diagnostics") ? pending : { ok: true, json: async () => logs }))
    render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
    const card = screen.getByText("Agent service").closest('[data-slot="card"]')!
    const title = card.querySelector('[data-slot="card-title"]')!
    expect(title.classList.contains("min-h-[1lh]")).toBe(true)
    expect(title.getAttribute("aria-busy")).toBe("true")
    expect(title.querySelector('[data-slot="skeleton"]')?.classList.contains("h-[1lh]")).toBe(true)
    await act(async () => { finish({ ok: true, json: async () => controlPlane }); await pending })
    await waitFor(() => expect(title.textContent).toBe("Runit running"))
    expect(title.getAttribute("aria-busy")).toBe("false")
    expect(title.querySelector('[data-slot="skeleton"]')).toBeNull()
    pending = new Promise(resolve => { finish = resolve })
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
    expect(title.textContent).toBe("Runit running")
    expect(title.querySelector('[data-slot="skeleton"]')).toBeNull()
    await act(async () => { finish({ ok: true, json: async () => controlPlane }); await pending })
    await waitFor(() => expect(screen.queryByText(/· refreshing/)).toBeNull())
  })

  it("summarizes actual local data without pretending Git publication is verified", async () => {
    const fetcher = mockFetch()
    vi.stubGlobal("fetch", fetcher)
    render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
    expect((await screen.findAllByText("Runit running")).length).toBeGreaterThan(0)
    expect(screen.queryByText("383")).toBeNull()
    expect(screen.getByText(/Uptime 6 d 19 h 50 min 15 s/)).toBeTruthy()
    expect(await screen.findByText(/agent-control/)).toBeTruthy()
    expect(screen.getByRole("button", { name: "Refresh" }).closest("header")).toBeTruthy()
    const navigation = screen.getByRole("tablist", { name: "Local Agent sections" })
    expect(navigation.classList.contains("bg-muted")).toBe(true)
    expect(navigation.classList.contains("flex-wrap")).toBe(true)
    expect(screen.getAllByRole("tab").every(tab => tab.classList.contains("h-10"))).toBe(true)
    expect(screen.getByRole("tabpanel").getAttribute("aria-labelledby")).toBe(screen.getByRole("tab", { name: "Overview" }).id)
    expect(screen.queryByRole("button", { name: "Pause log updates" })).toBeNull()
    expect(screen.getByRole("link", { name: "fixture/private-transport" }).getAttribute("href")).toBe("https://github.com/fixture/private-transport")
    expect(screen.queryByText("Not checked by panel")).toBeNull()
    expect(screen.queryByText("Agent monitoring", { exact: true })).toBeNull()
    expect(screen.queryByText("Log updates · 5s")).toBeNull()
    expect(screen.queryByText("GitHub delivery", { exact: true })).toBeNull()
    expect(screen.queryByText(/Current task:/)).toBeNull()
    expect(screen.queryByRole("button", { name: /Stop agent|Start agent|Restart agent/i })).toBeNull()
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2))
    expect(fetcher.mock.calls.every(call => call[1]?.method === "GET")).toBe(true)
    expect(fetcher.mock.calls.every(call => !call[0].includes("token"))).toBe(true)
  })

  it("shows the unmodified A8 log, without classifier, time conversion or masking", async () => {
    const fetcher = mockFetch()
    vi.stubGlobal("fetch", fetcher)
    render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
    fireEvent.click(screen.getByRole("tab", { name: "Live console" }))
    const raw = await screen.findByLabelText("Raw Agent console")
    await waitFor(() => expect(raw.textContent).toContain("TOKEN=exact-secret"))
    expect(raw.textContent).toContain("2026-11-20_15:00:00.123456")
    const card = raw.closest('[data-slot="card"]')
    const header = card?.querySelector('[data-slot="card-header"]')
    expect(header?.contains(screen.getByRole("button", { name: "Copy loaded log" }))).toBe(true)
    expect(header?.contains(screen.getByRole("button", { name: "Jump to latest" }))).toBe(true)
    expect(screen.queryByText("Raw log", { exact: true })).toBeNull()
    expect(screen.queryByText(/Termux svlogd\/current · original lines/)).toBeNull()
    expect(raw.textContent).toContain("[CMD] TOKEN=exact-secret command=echo raw")
    expect(raw.textContent).not.toContain("SERVICE")
    expect(screen.queryByLabelText("Filter Agent log")).toBeNull()
    expect(fetcher.mock.calls.some(([url]) => url.includes("mode=local-agent-raw-log"))).toBe(true)
  })

  it("retains exact raw lines on failed refresh and replaces them once retry succeeds", async () => {
    const newer = "2026-11-20_15:00:01.000000 second original line\n"
    let rawCalls = 0
    const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
      void options
      if (url.includes("mode=local-agent-raw-log")) {
        rawCalls++
        if (rawCalls === 2) return { ok: false }
        return {
          ok: true,
          headers: new Headers({
            "X-Agent-Log-Cursor": rawCalls === 1 ? "12:345:79" : "12:345:120",
            "X-Agent-Log-Reset": "0",
            "X-Agent-Log-More": "0",
          }),
          arrayBuffer: async () => new TextEncoder().encode(
            rawCalls === 1 ? rawEntry : rawEntry + newer,
          ).buffer,
        }
      }
      return {
        ok: true,
        json: async () => url.includes("mode=control-plane-diagnostics") ? controlPlane : logs,
      }
    })
    vi.stubGlobal("fetch", fetcher)
    render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
    fireEvent.click(screen.getByRole("tab", { name: "Live console" }))
    const raw = await screen.findByLabelText("Raw Agent console")
    await waitFor(() => expect(raw.textContent).toBe(rawEntry))
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
    expect((await screen.findByRole("alert")).textContent).toContain("Last read is still shown.")
    expect(raw.textContent).toBe(rawEntry)
    fireEvent.click(screen.getByRole("button", { name: "Retry raw log" }))
    await waitFor(() => expect(raw.textContent).toBe(rawEntry + newer))
    expect(screen.queryByText(/Raw log read failed/)).toBeNull()
    expect(rawCalls).toBe(3)
    expect(fetcher.mock.calls.every(([, options]) => options?.method === "GET")).toBe(true)
  })


  it.each(["empty continuation", "duplicate continuation"] as const)(
    "stops a stalled raw log %s without repeating requests or modifying genuine lines",
    async failure => {
      let rawCalls = 0
      const fetcher = vi.fn(async (url: string) => {
        if (url.includes("mode=local-agent-raw-log")) {
          rawCalls++
          const bytes = new TextEncoder().encode(
            rawCalls === 1 || failure === "duplicate continuation" ? rawEntry : "",
          )
          return {
            ok: true,
            headers: new Headers({
              "X-Agent-Log-Cursor": "12:345:79",
              "X-Agent-Log-Reset": "0",
              "X-Agent-Log-More": rawCalls === 1 ? "0" : "1",
            }),
            arrayBuffer: async () => bytes.buffer,
          }
        }
        return { ok: true, json: async () =>
          url.includes("mode=control-plane-diagnostics") ? controlPlane : logs }
      })
      vi.stubGlobal("fetch", fetcher)
      render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
      fireEvent.click(screen.getByRole("tab", { name: "Live console" }))
      const raw = await screen.findByLabelText("Raw Agent console")
      await waitFor(() => expect(raw.textContent).toBe(rawEntry))
      fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
      await waitFor(() =>
        expect(screen.getByText(/Raw log read failed/)).toBeTruthy())
      expect(raw.textContent).toBe(rawEntry)
      // A manual refresh resets its cursor. A duplicate is recognizable
      // only on the next continuation; an empty chunk fails immediately.
      const expectedReads = failure === "duplicate continuation" ? 3 : 2
      expect(rawCalls).toBe(expectedReads)
      expect(fetcher.mock.calls.filter(([url]) =>
        url.includes("mode=local-agent-raw-log"))).toHaveLength(expectedReads)
    },
  )

  it("commits bounded raw-log batches without losing cursor or source bytes", async () => {
    const lines = Array.from({ length: 9 }, (_, index) =>
      "2026-11-20_15:00:01.000000 entry=" + (index + 1) + "\n")
    let calls = 0
    const requests = vi.fn(async (url: string, options?: RequestInit) => {
      void options
      if (url.includes("mode=local-agent-raw-log")) {
        calls++
        if (calls === 10) return { ok: false, status: 503 }
        const initial = calls === 1
        const index = calls - 2
        return {
          ok: true,
          headers: new Headers({
            "X-Agent-Log-Cursor": initial ? "12:345:79" :
              "12:345:" + (100 + Math.min(index, 8)),
            "X-Agent-Log-Reset": "0",
            "X-Agent-Log-More": !initial && calls < 11 ? "1" : "0",
          }),
          arrayBuffer: async () => new TextEncoder()
            .encode(initial ? rawEntry : lines[Math.min(index, 8)]).buffer,
        }
      }
      return { ok: true, json: async () =>
        url.includes("mode=control-plane-diagnostics") ? controlPlane : logs }
    })
    vi.stubGlobal("fetch", requests)
    render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
    fireEvent.click(screen.getByRole("tab", { name: "Live console" }))
    const raw = await screen.findByLabelText("Raw Agent console")
    await waitFor(() => expect(raw.textContent).toBe(rawEntry))

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
    await waitFor(() => expect(screen.getByText(/Raw log read failed/)).toBeTruthy())
    expect(raw.textContent).toBe(lines.slice(0, 8).join(""))
    expect(raw.textContent).not.toContain(lines[8])

    fireEvent.click(screen.getByRole("button", { name: "Retry raw log" }))
    await waitFor(() => expect(raw.textContent).toBe(lines.join("")))
    const reads = requests.mock.calls.filter(([url]) =>
      url.includes("mode=local-agent-raw-log"))
    expect(reads).toHaveLength(11)
    expect(reads[9][0]).toContain("&cursor=12%3A345%3A107")
    expect(reads[10][0]).toContain("&cursor=12%3A345%3A107")
    expect(requests.mock.calls.every(([, options]) => options?.method === "GET")).toBe(true)
  })

  it("preserves the complete old log when a multi-chunk refresh fails and retries from zero", async () => {
    const newer = "2026-11-20_15:00:01.000000 verified replacement\n"
    let rawCalls = 0
    const requests = vi.fn(async (url: string, options?: RequestInit) => {
      void options
      if (url.includes("mode=local-agent-raw-log")) {
        rawCalls++
        if (rawCalls === 3) return { ok: false, status: 503 }
        const chunk = rawCalls === 1 ? rawEntry :
          rawCalls === 2 ? "2026-11-20_15:00:01.000000 incomplete\n" : newer
        return {
          ok: true,
          headers: new Headers({
            "X-Agent-Log-Cursor": rawCalls === 1 ? "12:345:79" :
              rawCalls === 2 ? "12:345:90" : "12:345:120",
            "X-Agent-Log-Reset": "0",
            "X-Agent-Log-More": rawCalls === 2 ? "1" : "0",
          }),
          arrayBuffer: async () => new TextEncoder().encode(chunk).buffer,
        }
      }
      return { ok: true, json: async () =>
        url.includes("mode=control-plane-diagnostics") ? controlPlane : logs }
    })
    vi.stubGlobal("fetch", requests)
    render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
    fireEvent.click(screen.getByRole("tab", { name: "Live console" }))
    const raw = await screen.findByLabelText("Raw Agent console")
    await waitFor(() => expect(raw.textContent).toBe(rawEntry))

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
    await waitFor(() => expect(screen.getByText(/Raw log read failed/)).toBeTruthy())
    expect(raw.textContent).toBe(rawEntry)
    expect(raw.textContent).not.toContain("incomplete")

    fireEvent.click(screen.getByRole("button", { name: "Retry raw log" }))
    await waitFor(() => expect(raw.textContent).toBe(newer))
    const reads = requests.mock.calls.filter(([url]) =>
      url.includes("mode=local-agent-raw-log"))
    expect(reads).toHaveLength(4)
    expect(reads[1][0]).not.toContain("&cursor=")
    expect(reads[2][0]).toContain("&cursor=12%3A345%3A90")
    expect(reads[3][0]).not.toContain("&cursor=")
    expect(requests.mock.calls.every(([, options]) => options?.method === "GET")).toBe(true)
  })

  it("always removes the temporary raw-log clipboard field when copy is refused", async () => {
    const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard")
    const command = Object.getOwnPropertyDescriptor(document, "execCommand")
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined })
    Object.defineProperty(document, "execCommand", {
      configurable: true,
      value: () => { throw new Error("copy rejected") },
    })
    try {
      vi.stubGlobal("fetch", mockFetch())
      render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
      fireEvent.click(screen.getByRole("tab", { name: "Live console" }))
      const raw = await screen.findByLabelText("Raw Agent console")
      await waitFor(() => expect(raw.textContent).toBe(rawEntry))
      fireEvent.click(screen.getByRole("button", { name: "Copy loaded log" }))
      expect(await screen.findByText("Copy unavailable in this browser")).toBeTruthy()
      expect(document.querySelector('textarea')).toBeNull()
      expect(raw.textContent).toBe(rawEntry)
    } finally {
      if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard)
      else Reflect.deleteProperty(navigator, "clipboard")
      if (command) Object.defineProperty(document, "execCommand", command)
      else Reflect.deleteProperty(document, "execCommand")
    }
  })

  it("allows manual raw refresh while paused without restarting the five-second poller", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
    const next = "2026-11-20_15:00:01.000001 another source line\n"
    let rawCalls = 0
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes("mode=local-agent-raw-log")) {
        rawCalls++
        return {
          ok: true,
          headers: new Headers({
            "X-Agent-Log-Cursor": rawCalls === 1 ? "12:345:79" : "12:345:120",
            "X-Agent-Log-Reset": "0",
            "X-Agent-Log-More": "0",
          }),
          arrayBuffer: async () => new TextEncoder().encode(
            rawCalls === 1 ? rawEntry : rawEntry + next,
          ).buffer,
        }
      }
      return { ok: true, json: async () =>
        url.includes("mode=control-plane-diagnostics") ? controlPlane : logs }
    })
    vi.stubGlobal("fetch", fetcher)
    render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
    fireEvent.click(screen.getByRole("tab", { name: "Live console" }))
    const raw = await screen.findByLabelText("Raw Agent console")
    await waitFor(() => expect(raw.textContent).toBe(rawEntry))
    fireEvent.click(screen.getByRole("button", { name: "Pause log updates" }))
    const paused = rawCalls
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(rawCalls).toBe(paused)
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
    await waitFor(() => expect(raw.textContent).toBe(rawEntry + next))
    expect(rawCalls).toBe(paused + 1)
    expect(screen.getByText("Paused")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Resume log updates" })).toBeTruthy()
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(rawCalls).toBe(paused + 1)
  })

  it("shows Reading for a pending manual fetch, then Paused without restarting polling", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
    let rawReads = 0
    let complete!: (result: {
      ok: boolean; headers: Headers; arrayBuffer: () => Promise<ArrayBuffer>
    }) => void
    const pending = new Promise<{
      ok: boolean; headers: Headers; arrayBuffer: () => Promise<ArrayBuffer>
    }>(resolve => { complete = resolve })
    const rawResponse = (value: string) => ({
      ok: true,
      headers: new Headers({
        "X-Agent-Log-Cursor": "12:345:79",
        "X-Agent-Log-Reset": "0",
        "X-Agent-Log-More": "0",
      }),
      arrayBuffer: async () => new TextEncoder().encode(value).buffer,
    })
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes("mode=local-agent-raw-log")) {
        rawReads++
        return rawReads === 1 ? rawResponse(rawEntry) : pending
      }
      return { ok: true, json: async () =>
        url.includes("mode=control-plane-diagnostics") ? controlPlane : logs }
    })
    vi.stubGlobal("fetch", fetcher)
    render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
    fireEvent.click(screen.getByRole("tab", { name: "Live console" }))
    const consoleView = await screen.findByLabelText("Raw Agent console")
    await waitFor(() => expect(consoleView.textContent).toBe(rawEntry))
    fireEvent.click(screen.getByRole("button", { name: "Pause log updates" }))
    expect(screen.getByText("Paused")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
    await waitFor(() => expect(rawReads).toBe(2))
    expect(screen.getByText("Reading")).toBeTruthy()
    expect(consoleView.textContent).toBe(rawEntry)
    await act(async () => { complete(rawResponse(rawEntry)); await pending })
    await waitFor(() => expect(screen.getByText("Paused")).toBeTruthy())
    expect(screen.queryByText("Reading")).toBeNull()
    expect(rawReads).toBe(2)
    await act(async () => { await vi.advanceTimersByTimeAsync(10000) })
    expect(rawReads).toBe(2)
  })

  it("can retry a failed manual raw read while remaining paused", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
    let rawCalls = 0
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes("mode=local-agent-raw-log")) {
        rawCalls++
        if (rawCalls === 2) return { ok: false }
        return {
          ok: true,
          headers: new Headers({
            "X-Agent-Log-Cursor": "12:345:79",
            "X-Agent-Log-Reset": "0",
            "X-Agent-Log-More": "0",
          }),
          arrayBuffer: async () => new TextEncoder().encode(rawEntry).buffer,
        }
      }
      return { ok: true, json: async () =>
        url.includes("mode=control-plane-diagnostics") ? controlPlane : logs }
    })
    vi.stubGlobal("fetch", fetcher)
    render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
    fireEvent.click(screen.getByRole("tab", { name: "Live console" }))
    const raw = await screen.findByLabelText("Raw Agent console")
    await waitFor(() => expect(raw.textContent).toBe(rawEntry))
    fireEvent.click(screen.getByRole("button", { name: "Pause log updates" }))
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
    const retry = await screen.findByRole("button", { name: "Retry raw log" })
    await waitFor(() => expect((retry as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(retry)
    await waitFor(() => expect(screen.queryByText(/Raw log read failed/)).toBeNull())
    expect(raw.textContent).toBe(rawEntry)
    expect(rawCalls).toBe(3)
    await act(async () => { await vi.advanceTimersByTimeAsync(10000) })
    expect(rawCalls).toBe(3)
    expect(screen.getByText("Paused")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Resume log updates" })).toBeTruthy()
  })

  it("polls task summaries independently of the raw console pause", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
    const fetcher = mockFetch()
    vi.stubGlobal("fetch", fetcher)
    const summaries = () => fetcher.mock.calls.filter(([url]) => url.includes("mode=local-agent-logs")).length
    const rawReads = () => fetcher.mock.calls.filter(([url]) => url.includes("mode=local-agent-raw-log")).length
    render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2))
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(summaries()).toBe(0)
    expect(screen.queryByRole("button", { name: "Pause log updates" })).toBeNull()
    fireEvent.click(screen.getByRole("tab", { name: "Live console" }))
    await waitFor(() => expect(rawReads()).toBe(1))
    fireEvent.click(screen.getByRole("button", { name: "Pause log updates" }))
    fireEvent.click(screen.getByRole("tab", { name: "Tasks & activity" }))
    await waitFor(() => expect(summaries()).toBe(1))
    expect(screen.queryByRole("button", { name: "Pause log updates" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Resume log updates" })).toBeNull()
    const counts = await screen.findByText("Local claims")
    const card = counts.closest('[data-slot="card"]')
    expect(card?.contains(screen.getByText("Local results"))).toBe(true)
    expect(card?.contains(screen.getByText("Unresolved claims"))).toBe(true)
    expect(card?.textContent).toContain("Task activity & performance")
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(summaries()).toBe(2)
    expect(rawReads()).toBe(1)
    fireEvent.click(screen.getByRole("tab", { name: "Live console" }))
    expect(screen.getByRole("button", { name: "Resume log updates" })).toBeTruthy()
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(rawReads()).toBe(1)
    expect(summaries()).toBe(2)
    expect(fetcher.mock.calls.every(call => call[1]?.method === "GET")).toBe(true)
  })

  it("reads summaries only for Tasks and preserves raw console polling", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
    const fetcher = mockFetch()
    vi.stubGlobal("fetch", fetcher)
    const summaries = () => fetcher.mock.calls.filter(([url]) => url.includes("mode=local-agent-logs")).length
    const rawReads = () => fetcher.mock.calls.filter(([url]) => url.includes("mode=local-agent-raw-log")).length
    render(<MemoryRouter initialEntries={["/local-agent?tab=diagnostics"]}><LocalAgentPage /></MemoryRouter>)
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1))
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(summaries()).toBe(0)
    fireEvent.click(screen.getByRole("tab", { name: "Overview" }))
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2))
    expect(summaries()).toBe(0)
    fireEvent.click(screen.getByRole("tab", { name: "Tasks & activity" }))
    await waitFor(() => expect(summaries()).toBe(1))
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(summaries()).toBe(2)
    fireEvent.click(screen.getByRole("tab", { name: "Live console" }))
    await waitFor(() => expect(rawReads()).toBe(1))
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(rawReads()).toBe(2)
    expect(summaries()).toBe(2)
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
    await waitFor(() => expect(rawReads()).toBe(3))
    expect(summaries()).toBe(2)
    fireEvent.click(screen.getByRole("tab", { name: "Overview" }))
    await waitFor(() => expect(screen.getByText("Runit running")).toBeTruthy())
    expect(summaries()).toBe(2)
  })

  it("refreshes each read-only source once and hides advanced details until requested", async () => {
    const fetcher = mockFetch()
    vi.stubGlobal("fetch", fetcher)
    render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2))
    const user = userEvent.setup()
    await user.click(screen.getByRole("button", { name: "Refresh" }))
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4))
    const overview = screen.getByRole("tab", { name: "Overview" })
    overview.focus()
    await user.keyboard("{End}")
    expect(screen.getByRole("tab", { name: "Diagnostics" }).getAttribute("aria-selected")).toBe("true")
    expect(screen.queryByText("Local Agent & PocketHost")).toBeNull()
    expect(screen.queryByRole("button", { name: "Pause log updates" })).toBeNull()
    const reveal = screen.getByRole("button", { name: "Show technical details" })
    const card = reveal.closest('[data-slot="card"]')
    await user.click(reveal)
    expect(card?.contains(screen.getByText("Local Agent & PocketHost"))).toBe(true)
    expect(fetcher).toHaveBeenCalledTimes(4)
    for (const mode of ["control-plane-diagnostics", "local-agent-setup"]) {
      expect(fetcher.mock.calls.filter(([url]) => url.includes("mode=" + mode))).toHaveLength(2)
    }
  })

  it("does not infer healthy execution from missing timing history", async () => {
    vi.stubGlobal("fetch", mockFetch())
    render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
    fireEvent.click(screen.getByRole("tab", { name: "Tasks & activity" }))
    expect(await screen.findByText("Task timing history unavailable.")).toBeTruthy()
    expect(screen.queryByText(/No active duration alerts/)).toBeNull()
  })

  it("shows available aggregate timings and alerts without task identifiers", async () => {
    const withLatency = {
      ...logs,
      latency: {
        version: 1, source: "termux-agent-local-task-spool", mode: "event-driven",
        state: "ok", observedAt: "2026-11-20T12:00:00.000Z", sampleCount: 6,
        medianSeconds: 21, p95Seconds: 420, latestSeconds: 420,
        alerts: ["repeated-long-execution", "execution-timeout"],
        recent: [{ at: "2026-11-20T12:00:00.000Z", seconds: 420, status: "failed" }],
      },
    }
    const fetcher = vi.fn(async (url: string) => ({
      ok: true, json: async () => url.includes("mode=control-plane-diagnostics")
        ? controlPlane : withLatency,
    }))
    vi.stubGlobal("fetch", fetcher)
    render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
    fireEvent.click(screen.getByRole("tab", { name: "Tasks & activity" }))
    expect(await screen.findByText(/Performance attention required/)).toBeTruthy()
    expect(screen.getAllByText("7 min").length).toBeGreaterThan(1)
    expect(screen.getByText(/Three of the last five/)).toBeTruthy()
    expect(screen.getByText(/exceeded its execution time budget/)).toBeTruthy()
    expect(JSON.stringify(withLatency)).not.toContain("secret-command")
  })

  it("handles errors with explicit unknown status and never suggests successful publication", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false })))
    render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
    const feedback = await screen.findByText("Local Agent status unavailable.")
    expect(feedback.getAttribute("role")).toBe("status")
    expect(feedback.classList.contains("text-destructive")).toBe(false)
    expect(screen.getAllByText("Not verified").length).toBeGreaterThan(0)
    expect(screen.queryByText("Not checked by panel")).toBeNull()
  })
})

describe("diagnostic data contracts and duration formatting", () => {
  it("formats elapsed seconds without misrepresenting exact calendar months", () => {
    expect(formatAgentDuration(589815)).toBe("6 d 19 h 50 min 15 s")
    expect(formatAgentDuration(420)).toBe("7 min")
    expect(formatAgentDuration(null)).toBe("Not measured")
    expect(formatAgentDuration(31 * 86400)).toContain("≈")
  })
  it("rejects forged raw logs, secrets or commands", () => {
    expect(() => localAgentLogSchema.parse({ ...logs, token: "secret" })).toThrow()
    expect(() => localAgentLogSchema.parse({ ...logs,
      events: [{ ...logs.events[0], raw: "secret" }],
    })).toThrow()
    expect(() => localAgentLogSchema.parse({ ...logs,
      events: [{ ...logs.events[0], message: "secret" }],
    })).toThrow()
    expect(() => localAgentLogSchema.parse({ ...logs, latency: {
      version: 1, source: "termux-agent-local-task-spool", mode: "event-driven",
      state: "ok", observedAt: "2026-11-20T12:00:00.000Z", sampleCount: 1,
      medianSeconds: 12, p95Seconds: 12, latestSeconds: 12, alerts: ["restart-agent"],
      recent: [{ at: "2026-11-20T12:00:00.000Z", seconds: 12, status: "done" }],
    } })).toThrow()
  })
})

describe("PocketHost Agent setup with independent legacy transport", () => {
  it("shows the prepared configurator, selects a private repo, retries a rejected credential and confirms the new binding", async () => {
    const prepared = { ...setup, state: "prepared-disabled", version: "4.20.16",
      sourceSha: "a".repeat(40), service: "stopped", retention: 50 }
    const configured = { ...prepared, state: "configured", service: "running",
      binding: { repository: "fixture/new-private", branch: "agent-control",
        hostId: "pockethost-fixture", installationId: "new-installation" } }
    let paired = false
    let attempts = 0
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        const input = JSON.parse(String(init.body))
        if (input.action === "github-account") {
          expect(input.name).toBe("inspect")
          return { ok: true, json: async () => ({ configured: true, login: "fixture", complete: true,
            repositories: [{ name: "fixture/new-private", private: true },
              { name: "fixture/public", private: false }] }) }
        }
        expect(input.action).toBe("local-agent-setup")
        expect(input.path).toBe("fixture/new-private")
        attempts++
        if (attempts === 1) return { ok: false }
        paired = true
        return { ok: true, json: async () => configured }
      }
      return { ok: true, json: async () =>
        url.includes("mode=local-agent-setup") ? (paired ? configured : prepared) :
        url.includes("mode=github-account") ? { configured: true, login: "fixture" } :
        url.includes("mode=control-plane-diagnostics") ? controlPlane : logs }
    })
    vi.stubGlobal("fetch", fetcher)
    render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
    expect(await screen.findByText(/ready to configure/)).toBeTruthy()
    expect(screen.getByRole("link", { name: "fixture/private-transport" })).toBeTruthy()
    const save = screen.getByRole("button", { name: "Save & Start" })
    expect((save as HTMLButtonElement).disabled).toBe(true)
    const user = userEvent.setup()
    await user.click(await screen.findByRole("button", { name: "Load repositories" }))
    const picker = await screen.findByLabelText("Repository")
    expect(picker.textContent).toContain("Select private repository")
    await user.click(picker)
    expect(screen.queryByText("fixture/public · Public")).toBeNull()
    await user.click(await screen.findByText("fixture/new-private · Private"))
    await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(false))
    const token = screen.getByLabelText("Write token (optional)") as HTMLInputElement
    fireEvent.change(token, { target: { value: "invalid-fixture-token" } })
    await user.click(save)
    await waitFor(() => expect(attempts).toBe(1))
    await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(false))
    expect(token.value).toBe("")
    fireEvent.change(token, { target: { value: "github_pat_fixture_not_a_real_credential" } })
    await user.click(save)
    expect(await screen.findByRole("button", { name: "Copy ChatGPT pairing instructions" })).toBeTruthy()
    expect(screen.getByRole("link", { name: "fixture/new-private" })).toBeTruthy()
    expect(screen.queryByText("Not checked by panel")).toBeNull()
    expect(screen.getByRole("link", { name: "fixture/private-transport" })).toBeTruthy()
    expect(attempts).toBe(2)
    await user.click(screen.getByRole("button", { name: "Copy ChatGPT pairing instructions" }))
    const instructions = await navigator.clipboard.readText()
    const firstTask = instructions.split("\n").find(line => line.startsWith("First test task JSON: "))
    expect(firstTask).toBeTruthy()
    const task = JSON.parse(firstTask!.slice("First test task JSON: ".length))
    expect(task).toMatchObject({
      target_host_id: "pockethost-fixture", target_installation_id: "new-installation",
      commands: ["printf pockethost-ready"], command_timeout: 30, task_timeout: 120,
    })
    expect(task.task_timeout).toBeGreaterThan(task.command_timeout + 60)
  })
})
