import * as React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import userEvent from "@testing-library/user-event"
import LocalAgentPage from "@/app/local-agent/page"
import { PanelAuthContext } from "@/app/security/panel-auth-client"
import { formatAgentDuration } from "@/lib/local-agent-time"
import { localAgentLogSchema } from "@/lib/local-agent-logs-schema"

import { controlPlane, logs, setup, mockFetch } from "./local-agent-page.fixtures"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, onRefresh, refreshDisabled }: { children: React.ReactNode; onRefresh?: () => void; refreshDisabled?: boolean }) => <main>
    {onRefresh && <header><button aria-label="Refresh" className="min-h-10 min-w-10" disabled={refreshDisabled} onClick={onRefresh}>Refresh</button></header>}
    {children}
  </main>,
}))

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
    const metric = screen.getByText("Last local result").parentElement!
    const metricValue = metric.querySelector('[aria-busy="true"]')!
    const metricSkeleton = metricValue.querySelector('[data-slot="skeleton"]')!
    expect(metricSkeleton.getAttribute("aria-hidden")).toBe("true")
    expect(metricSkeleton.closest("p")).toBeNull()
    await act(async () => { finish({ ok: true, json: async () => controlPlane }); await pending })
    await waitFor(() => expect(title.textContent).toBe("Runit running"))
    expect(metricValue.getAttribute("aria-busy")).toBe("false")
    expect(metricValue.querySelector('[data-slot="skeleton"]')).toBeNull()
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

  it("refreshes each read-only source once and shows diagnostics directly", async () => {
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
    expect(screen.getByText("Source revision")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Pause log updates" })).toBeNull()
    expect(screen.queryByRole("button", { name: /technical details/i })).toBeNull()
    expect(screen.getByText("Local task spool")).toBeTruthy()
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
    expect(screen.queryByRole("button", { name: "Save & Start" })).toBeNull()
    const user = userEvent.setup()
    await user.click(await screen.findByRole("button", { name: "Load repositories" }))
    const picker = await screen.findByLabelText("Repository")
    expect(picker.textContent).toContain("Select private repository")
    await user.click(picker)
    expect(screen.queryByText("fixture/public · Public")).toBeNull()
    await user.click(await screen.findByText("fixture/new-private · Private"))
    const save = await screen.findByRole("button", { name: "Save & Start" })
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


describe("Fresh standalone Agent onboarding", () => {
  const prepared = { ...setup, state: "prepared-disabled", version: "4.20.16",
    sourceSha: "a".repeat(40), service: "stopped", legacyBinding: null, retention: 50 }
  const stopped = { ...controlPlane, localAgent: { ...controlPlane.localAgent,
    runit: { state: "stopped", uptimeSeconds: null, error: null },
    claims: 0, spooled: 0, lastResult: null, lastResultAt: null } }
  it("shows a clear next step instead of stopped activity before connecting GitHub", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({ ok: true, json: async () =>
      url.includes("mode=local-agent-setup") ? prepared :
      url.includes("mode=github-account") ? { configured: false, login: null } : stopped })))
    render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
    expect(await screen.findByText("Ready to configure", { exact: true })).toBeTruthy()
    expect((await screen.findByRole("link", { name: "Connect GitHub" })).getAttribute("href")).toBe("/github")
    expect(screen.queryByText("Latest activity")).toBeNull()
    expect(screen.queryByText("Runit stopped")).toBeNull()
    expect(screen.queryByRole("button", { name: "Load repositories" })).toBeNull()
    expect(screen.queryByLabelText("Write token (optional)")).toBeNull()
    expect(screen.queryByRole("button", { name: "Save & Start" })).toBeNull()
  })
  it("does not mistake an unavailable GitHub read for a disconnected account", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
      ok: !url.includes("mode=github-account"),
      json: async () => url.includes("mode=local-agent-setup") ? prepared : stopped,
    })))
    render(<MemoryRouter><LocalAgentPage /></MemoryRouter>)
    expect(await screen.findByText("GitHub connection unconfirmed")).toBeTruthy()
    expect(screen.queryByRole("link", { name: "Connect GitHub" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Save & Start" })).toBeNull()
  })
})

it("keeps the native protected Agent status visible and host controls local", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
  const status = { state: "configured", entry: "remote", username: "fixture", authenticated: true, localControl: false, loginRequired: true } as const
  const publicSetup = { ...setup, state: "configured", service: "running", version: "4.20.16",
    binding: null, legacyBinding: null, retention: 50 }
  const operations = {
    version: 1, observedAt: "2026-12-05T05:00:00Z",
    agent: { state: "running", pid: 123, uptimeSeconds: 100, sourceSha: null, supportsPause: true },
    ssh: { state: "unavailable", pid: null, uptimeSeconds: null, listen: "unverified", address: "192.168.0.16", port: 8022 },
    intake: "active", current: [], recent: [], claims: null, results: null, remoteQueue: "not-checked",
  }
  const request = vi.fn(async (url: string, init?: RequestInit) => {
    expect(init?.method).toBe("GET")
    const mode = new URL(url, "http://fixture.test").searchParams.get("mode")
    if (mode === "control-plane-diagnostics") return { ok: true, json: async () => controlPlane }
    if (mode === "local-agent-setup") return { ok: true, json: async () => publicSetup }
    if (mode === "local-agent-operations") return { ok: true, json: async () => operations }
    throw new Error("Unexpected protected Agent request: " + mode)
  })
  vi.stubGlobal("fetch", request)
  render(<PanelAuthContext.Provider value={{ status, refresh: async () => status }}><MemoryRouter initialEntries={["/local-agent"]}><LocalAgentPage /></MemoryRouter></PanelAuthContext.Provider>)
  expect(screen.getAllByRole("tablist", { name: "Local Agent sections" })).toHaveLength(1)
  expect((await screen.findAllByText("Runit running")).length).toBeGreaterThan(0)
  expect(await screen.findByText("Configured", { exact: true })).toBeTruthy()
  expect(screen.getByText("Pair the device on the local panel.")).toBeTruthy()
  expect(screen.queryByRole("link", { name: "fixture/private-transport" })).toBeNull()
  expect(screen.queryByText("fixture-host")).toBeNull()
  expect(screen.queryByText("fixture-installation")).toBeNull()
  expect(screen.queryByRole("button", { name: "Copy ChatGPT pairing instructions" })).toBeNull()
  expect(screen.queryByRole("button", { name: "Save & Start" })).toBeNull()

  fireEvent.click(screen.getByRole("tab", { name: "Control" }))
  expect(await screen.findByText("Start, stop or pause the Agent on the local panel.")).toBeTruthy()
  const stop = screen.getByRole<HTMLButtonElement>("button", { name: "Stop Agent" })
  expect(stop.disabled).toBe(true)
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Pause new tasks" }).disabled).toBe(true)
  fireEvent.click(stop)
  expect(screen.queryByRole("dialog")).toBeNull()

  fireEvent.click(screen.getByRole("tab", { name: "Live console" }))
  expect(screen.getByText("Read the raw console on the local panel.")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Pause log updates" })).toBeNull()
  await act(async () => { await vi.advanceTimersByTimeAsync(10000) })
  expect(request.mock.calls.some(([url]) => url.includes("mode=local-agent-operations"))).toBe(true)
  expect(request.mock.calls.some(([url]) => url.includes("mode=local-agent-raw-log"))).toBe(false)
  expect(request.mock.calls.every(([, init]) => init?.method === "GET")).toBe(true)
})
