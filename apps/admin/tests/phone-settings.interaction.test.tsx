import * as React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, onRefresh, refreshDisabled }: { children: React.ReactNode; onRefresh?: () => void; refreshDisabled?: boolean }) => <main>
    {onRefresh && <header><button aria-label="Refresh" className="min-h-10 min-w-10" disabled={refreshDisabled} onClick={onRefresh}>Refresh</button></header>}
    {children}
  </main>,
}))
import PhoneSettingsPage from "@/app/phone-settings/page"

const status = {
  version: 1, source: "android-companion", connected: true, authorized: true,
  mode: "adb", uid: 2000, observedAt: "2026-11-10T22:00:00.000Z",
  cpuPercent: 12, visibleProcesses: 120, capabilities: [],
}
const system = {
  version: 1, source: "android-companion", connected: true, authorized: true,
  mode: "adb", observedAt: "2026-11-10T22:00:00.000Z",
  processes: [], processesTruncated: false,
  power: { batteryLevel: 100, batteryTemperatureC: 31, charging: true,
    memoryTotalKb: 7000000, memoryAvailableKb: 2500000 },
  settings: { brightness: 154, airplaneMode: false, screenTimeoutMs: 600000 },
  services: { names: [], truncated: false },
}
function mount(disconnected = false) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      const payload = JSON.parse(String(init.body)) as { action: string }
      return { ok: true, json: async () => ({
        success: true, action: payload.action, mode: "adb", output: "", durationMs: 2,
      }) }
    }
    expect(init?.method).toBe("GET")
    return { ok: true, json: async () => url.endsWith("/status") ?
      { ...status, connected: !disconnected, authorized: !disconnected,
        mode: disconnected ? "none" : "adb",
        uid: disconnected ? null : 2000,
        cpuPercent: disconnected ? null : 12,
        visibleProcesses: disconnected ? null : 120 } : system }
  })
  vi.stubGlobal("fetch", fetchMock)
  render(<MemoryRouter><PhoneSettingsPage /></MemoryRouter>)
  return fetchMock
}
afterEach(() => vi.unstubAllGlobals())

describe("dedicated Phone Settings", () => {
  it("shows saved display values, clear scope and deliberate brightness actions", async () => {
    const calls = mount()
    await screen.findByText("10 min")
    expect(screen.getByRole("button", { name: "Refresh" }).closest("header")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Check mode" }).classList.contains("h-8")).toBe(true)
    const slider = screen.getByRole("slider", { name: "Set screen brightness" })
    expect(slider.getAttribute("value")).toBe("154")
    expect(screen.getByText(/Adaptive brightness can override the stored level/)).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Save brightness" })).toBeNull()

    fireEvent.change(slider, { target: { value: "7" } })
    expect(calls.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(0)
    fireEvent.click(screen.getByRole("button", { name: "Save brightness" }))
    await waitFor(() => expect(calls.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(1))
    const post = calls.mock.calls.find(call => call[1]?.method === "POST")
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ action: "brightness", target: "", value: "7" })
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save brightness" })).toBeNull())
    expect((slider as HTMLInputElement).value).toBe("154")

    const timeout = screen.getByRole("combobox", { name: "Set screen timeout" })
    fireEvent.change(timeout, { target: { value: "30000" } })
    fireEvent.click(screen.getByRole("button", { name: "Save timeout" }))
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save timeout" })).toBeNull())
    expect((timeout as HTMLSelectElement).value).toBe("")
    expect(calls.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(2)
    expect(screen.getByText("Display & screen")).toBeTruthy()
  })

  it("checks adaptive mode without hidden shell calls and switches to safe manual brightness", async () => {
    let mode = 1
    let stored = 0
    const commands: string[] = []
    const shellResult = (stdout = "") => ({
      action: "shell", mode: "adb", success: true, exitCode: 0, stdout,
    })
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/remote-shell/run")) {
        const command = JSON.parse(String(init?.body)).command as string
        commands.push(command)
        if (command === "settings get system screen_brightness_mode") {
          return { ok: true, json: async () => shellResult(String(mode)) }
        }
        if (command === "settings put system screen_brightness 128") {
          stored = 128
          return { ok: true, json: async () => shellResult() }
        }
        if (command === "settings put system screen_brightness_mode 0") {
          mode = 0
          return { ok: true, json: async () => shellResult() }
        }
        if (command === "settings get system screen_brightness") {
          return { ok: true, json: async () => shellResult(String(stored)) }
        }
        throw new Error("Unexpected Shizuku shell command: " + command)
      }
      return { ok: true, json: async () => url.endsWith("/status") ? status :
        { ...system, settings: { ...system.settings, brightness: stored } } }
    })
    vi.stubGlobal("fetch", fetchMock)
    render(<MemoryRouter><PhoneSettingsPage /></MemoryRouter>)
    await screen.findByText("10 min")
    expect(commands).toEqual([])

    fireEvent.click(screen.getByRole("button", { name: "Check mode" }))
    expect(await screen.findByText("Adaptive · Android may override the slider")).toBeTruthy()
    expect(commands).toEqual(["settings get system screen_brightness_mode"])

    fireEvent.click(screen.getByRole("button", { name: /Switch to manual/ }))
    await screen.findByText(/Manual mode verified; brightness stored as 128/)
    expect(mode).toBe(0)
    expect(stored).toBe(128)
    expect(commands).toEqual([
      "settings get system screen_brightness_mode",
      "settings put system screen_brightness 128",
      "settings put system screen_brightness_mode 0",
      "settings get system screen_brightness_mode",
      "settings get system screen_brightness",
    ])
    await waitFor(() => expect((screen.getByRole("slider", { name: "Set screen brightness" }) as HTMLInputElement).value).toBe("128"))
    expect(fetchMock.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(5)
  })

  it("reports an unavailable Android bridge neutrally and keeps stale display settings read-only", async () => {
    let unavailable = false
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      expect(init?.method).toBe("GET")
      return { ok: !unavailable, json: async () => url.endsWith("/status") ? status : system }
    })
    vi.stubGlobal("fetch", fetcher)
    render(<MemoryRouter><PhoneSettingsPage /></MemoryRouter>)
    await screen.findByText("10 min")
    unavailable = true
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
    const feedback = await screen.findByText("Android bridge unavailable.")
    expect(feedback.getAttribute("role")).toBe("status")
    expect(feedback.classList.contains("text-destructive")).toBe(false)
    expect(screen.getByText("10 min")).toBeTruthy()
    expect(screen.getByRole("slider", { name: "Set screen brightness" }).hasAttribute("disabled")).toBe(true)
    expect(screen.getByRole("combobox", { name: "Set screen timeout" }).hasAttribute("disabled")).toBe(true)
    expect(fetcher.mock.calls.every(([, options]) => options?.method === "GET")).toBe(true)
  })

  it("does not offer settings writes on unauthorized Shizuku", async () => {
    const calls = mount(true)
    const feedback = await screen.findByText("PocketHost Companion disconnected.")
    expect(feedback.getAttribute("role")).toBe("status")
    expect(feedback.classList.contains("text-destructive")).toBe(false)
    expect(screen.queryByText("No verified sample")).toBeNull()
    expect(screen.queryByText("Bridge not verified")).toBeNull()
    const slider = screen.getByRole("slider", { name: "Set screen brightness" })
    expect(slider.hasAttribute("disabled")).toBe(true)
    expect(screen.getByRole("combobox", { name: "Set screen timeout" }).hasAttribute("disabled")).toBe(true)
    expect(calls.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(0)
    expect(calls.mock.calls.some(call => String(call[0]).endsWith("/system"))).toBe(false)
  })
})

it("preserves draft controls while a delayed phone read locks writes", async () => {
  const delay = { gate: undefined as Promise<void> | undefined }
  let releaseRead!: () => void
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    expect(init?.method).toBe("GET")
    await delay.gate
    return { ok: true, json: async () => url.endsWith("/status") ? status : system }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter><PhoneSettingsPage /></MemoryRouter>)
  await screen.findByText("10 min")
  fireEvent.change(screen.getByRole("slider", { name: "Set screen brightness" }), { target: { value: "180" } })
  fireEvent.change(screen.getByRole("combobox", { name: "Set screen timeout" }), { target: { value: "30000" } })
  const brightness = screen.getByRole("button", { name: "Save brightness" }) as HTMLButtonElement
  const timeout = screen.getByRole("button", { name: "Save timeout" }) as HTMLButtonElement
  delay.gate = new Promise(resolve => { releaseRead = resolve })
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
  expect(screen.getByRole("button", { name: "Save brightness" })).toBe(brightness)
  expect(screen.getByRole("button", { name: "Save timeout" })).toBe(timeout)
  expect(brightness.disabled && timeout.disabled).toBe(true)
  fireEvent.click(brightness)
  fireEvent.click(timeout)
  await act(async () => { releaseRead() })
  await waitFor(() => expect(brightness.disabled || timeout.disabled).toBe(false))
  expect(fetcher.mock.calls.every(([, options]) => options?.method === "GET")).toBe(true)
})
