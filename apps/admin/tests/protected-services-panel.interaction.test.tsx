import * as React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { ProtectedServicePanel, ProtectedServicePanels } from "@/app/termux/protected-services-panel"
import { protectedServiceSchema } from "@/lib/protected-service-schema"

const make = (service: string) => ({
  version: 1, mode: "read-only", service,
  observedAt: "2026-11-13T18:00:00.000Z",
  runit: { state: "running", uptimeSeconds: 200, error: null },
  process: { pid: 98, startTicks: "555", rssMiB: 4,
    identity: "runit-consistent-not-owned" },
  health: { state: "unverified", reason: "runit-is-not-application-health-proof" },
  config: { state: "ok", scope: "direct-file-not-effective-runtime",
    settings: service === "sshd" ? [{ name: "port", value: "8022" }] : [],
    truncated: false, error: null },
  logs: { state: "ok", events: [{ kind: "connection", timestamp: null }], error: null },
  notice: "external-protected-no-lifecycle-control",
})
afterEach(() => vi.unstubAllGlobals())
describe("SSH and Mosquitto diagnostic cards", () => {
  it("shows independent read-only results with no lifecycle controls", async () => {
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      expect(init?.method).toBe("GET")
      return { ok: true, json: async () => url.includes("mqtt-loopback-health")
        ? { version: 1, checkedAt: "2026-11-13T18:00:00.000Z", state: "ready", reason: "mqtt-connack" }
        : make(url.includes("ssh-diagnostics") ? "sshd" : "mosquitto") }
    })
    vi.stubGlobal("fetch", fetcher)
    render(<ProtectedServicePanels />)
    await screen.findByText("port: 8022")
    expect(screen.getAllByText(/PID 98/)).toHaveLength(2)
    expect(screen.queryByRole("button", { name: /restart|stop|start/i })).toBeNull()
    expect(screen.queryByRole("button", { name: "Check MQTT" })).toBeNull()
    expect(screen.getByText("port: 8022").closest("details")).toBeNull()
    expect(screen.getAllByText(/connection · time unavailable/).every(node => !node.closest("details"))).toBe(true)
    expect(fetcher.mock.calls).toHaveLength(3)
    expect(fetcher.mock.calls.every(call => call[1]?.method === "GET")).toBe(true)
  })
  it("isolates a missing service and rejects mismatched service payload", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
      ok: true,
      json: async () => make(url.includes("mqtt-") ? "sshd" : "sshd"),
    })))
    render(<ProtectedServicePanels />)
    await screen.findByText(/Mosquitto \/ MQTT diagnostics unavailable/)
    expect(screen.getByText("port: 8022")).toBeTruthy()
    expect(screen.queryByText("token=secret")).toBeNull()
  })
  it("reads MQTT independently on entry and refresh when config diagnostics are unavailable", async () => {
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      expect(init?.method ?? "GET").toBe("GET")
      return url.includes("mqtt-loopback-health")
        ? { ok: true, json: async () => ({ version: 1, checkedAt: "2026-11-13T18:00:00.000Z", state: "ready", reason: "mqtt-connack" }) }
        : { ok: false }
    })
    vi.stubGlobal("fetch", fetcher)
    const view = render(<ProtectedServicePanel service="mosquitto" />)
    await screen.findByText(/diagnostics unavailable/)
    await screen.findByText("Ready · CONNACK")
    expect(fetcher.mock.calls).toHaveLength(2)
    expect(screen.queryByRole("button", { name: "Check MQTT" })).toBeNull()
    view.rerender(<ProtectedServicePanel service="mosquitto" refreshToken={1} />)
    await waitFor(() => expect(fetcher.mock.calls).toHaveLength(4))
    await screen.findByText("Ready · CONNACK")
  })
  it("keeps a longer event collection collapsible but short diagnostics visible", async () => {
    const data = make("sshd")
    data.logs.events = Array.from({ length: 5 }, () => ({ kind: "connection", timestamp: null }))
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => data })))
    render(<ProtectedServicePanel service="sshd" />)
    const port = await screen.findByText("port: 8022")
    expect(port.closest("details")).toBeNull()
    expect(screen.getByText("Log events · ok").closest("details")?.open).toBe(false)
  })
  it("schema refuses raw config/log secrets and fictional health assertions", () => {
    expect(() => protectedServiceSchema.parse({ ...make("sshd"), credentials: "secret" })).toThrow()
    expect(() => protectedServiceSchema.parse({
      ...make("mosquitto"), health: { state: "healthy" },
    })).toThrow()
    expect(() => protectedServiceSchema.parse({
      ...make("sshd"), config: { ...make("sshd").config, raw: "password x" },
    })).toThrow()
  })
})

it("allows only verified MQTT actions and refreshes the actual receipt", async () => {
  let running = false
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      expect(JSON.parse(String(init.body))).toEqual({ action: "mqtt-lifecycle", name: "start" })
      running = true
      return { ok: true, json: async () => ({ verified: true, state: "running", autostart: false }) }
    }
    return { ok: true, json: async () => url.includes("mqtt-loopback-health")
      ? { version: 1, checkedAt: "2026-11-13T18:00:00.000Z", state: "ready", reason: "mqtt-connack" }
      : { ...make("mosquitto"), mqttLifecycle: { verified: true, state: running ? "running" : "stopped", autostart: false } } }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<ProtectedServicePanel service="mosquitto" />)
  const start = await screen.findByRole("button", { name: "Start" }) as HTMLButtonElement
  expect(screen.queryByRole("button", { name: "Stop" })).toBeNull()
  expect(screen.getByRole("button", { name: "Diagnostics" })).toBeTruthy()
  await waitFor(() => expect(start.disabled).toBe(false))
  fireEvent.click(start)
  await waitFor(() => expect((screen.getByRole("button", { name: "Stop" }) as HTMLButtonElement).disabled).toBe(false))
  expect(screen.queryByRole("button", { name: "Start" })).toBeNull()
  expect(fetcher.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(1)
})


it("keeps MQTT configuration and numerous log events out of the main workspace in a bounded diagnostics dialog", async () => {
  const data = make("mosquitto")
  data.logs.events = Array.from({ length: 16 }, () => ({ kind: "connection", timestamp: null }))
  vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
    ok: true, json: async () => url.includes("mqtt-loopback-health")
      ? { version: 1, checkedAt: "2026-11-13T18:00:00.000Z", state: "ready", reason: "mqtt-connack" }
      : { ...data, mqttLifecycle: { verified: true, state: "running", autostart: false } }
  })))
  render(<ProtectedServicePanel service="mosquitto" explorer />)
  const trigger = await screen.findByRole("button", { name: "Diagnostics" })
  expect(screen.queryByText("No explicit listener settings.")).toBeNull()
  expect(screen.queryByText("connection · time unavailable")).toBeNull()
  fireEvent.click(trigger)
  expect(await screen.findByRole("heading", { name: "Configuration & logs" })).toBeTruthy()
  const region = screen.getByRole("region", { name: "Broker diagnostics" })
  expect(region.classList.contains("max-h-80")).toBe(true)
  expect(region.classList.contains("overflow-y-auto")).toBe(true)
  expect(screen.getAllByText("connection · time unavailable")).toHaveLength(16)
})
