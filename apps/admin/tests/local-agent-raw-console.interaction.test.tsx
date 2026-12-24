import * as React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import LocalAgentPage from "@/app/local-agent/page"

import { controlPlane, logs, rawEntry, mockFetch } from "./local-agent-page.fixtures"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, onRefresh, refreshDisabled }: { children: React.ReactNode; onRefresh?: () => void; refreshDisabled?: boolean }) => <main>
    {onRefresh && <header><button aria-label="Refresh" className="min-h-10 min-w-10" disabled={refreshDisabled} onClick={onRefresh}>Refresh</button></header>}
    {children}
  </main>,
}))

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe("Local Agent raw console", () => {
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
})
