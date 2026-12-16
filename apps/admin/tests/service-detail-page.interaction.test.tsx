import * as React from "react"
import { afterEach, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, onRefresh }: { children: React.ReactNode; onRefresh?: () => void }) => <>
    {onRefresh && <header><button onClick={onRefresh}>Refresh</button></header>}
    <main>{children}</main>
  </>,
}))

import ServiceDetailPage from "@/app/services/service-detail-page"
import { LocalAgentOperationsPanel } from "@/app/local-agent/operations-panel"
import { SSHConnectionsPanel } from "@/app/local-agent/ssh-connections-panel"

afterEach(() => vi.unstubAllGlobals())

const services = [
  ["cloudflare", "cloudflare-diagnostics"],
  ["ssh", "ssh-server"],
  ["mqtt", "mqtt-diagnostics"],
] as const

it.each(services)("only requests the %s service diagnostics", async (service, mode) => {
  const fetchMock = vi.fn(async (_input: RequestInfo | URL, _options?: RequestInit) => {
    void _input
    void _options
    return { ok: false, status: 503 }
  })
  vi.stubGlobal("fetch", fetchMock)
  render(<MemoryRouter initialEntries={["/services/" + service]}>
    <Routes><Route path="/services/:serviceId" element={<ServiceDetailPage />} /></Routes>
  </MemoryRouter>)
  await waitFor(() => expect(fetchMock.mock.calls.some(call =>
    String(call[0]).includes("/api/v1/termux-admin?mode=" + mode))).toBe(true))
  if (service === "cloudflare") expect(screen.getAllByText("Protected · read-only").length).toBeGreaterThan(0)
  else if (service === "ssh") expect(screen.getByText("SSH Server")).toBeTruthy()
  else expect(screen.getByRole("heading", { name: "MQTT Explorer" })).toBeTruthy()
  expect(screen.queryByRole("link", { name: "All services" })).toBeNull()
  const navigation = screen.getByRole("navigation", { name: "Service sections" })
  expect(navigation.parentElement?.firstElementChild).toBe(navigation)
  expect(screen.queryByRole("link", { name: "Runit" })).toBeNull()
  expect(navigation.querySelectorAll("a")).toHaveLength(3)
  expect(navigation.querySelector('[aria-current="page"]')?.getAttribute("href")).toBe("/services/" + service)
  if (service === "ssh") {
    expect(screen.queryByRole("link", { name: "Manage saved connections" })).toBeNull()
    expect(fetchMock.mock.calls.some(call => String(call[0]).includes("mode=ssh-connections"))).toBe(false)
  }
  expect(fetchMock.mock.calls.every(call => (call[1]?.method ?? "GET") === "GET")).toBe(true)
})

it.each([
  ["cloudflare", "/api/v1/sites/publications", "Refresh publication"],
  ["mqtt", "/api/v1/termux-admin?mode=mqtt-loopback-health", "Check MQTT"],
] as const)("reads %s status on entry and toolbar refresh", async (service, endpoint, retiredButton) => {
  const request = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    expect(String(url)).toMatch(/^\/api\/v1\//)
    expect(init?.method ?? "GET").toBe("GET")
    return { ok: false }
  })
  vi.stubGlobal("fetch", request)
  render(<MemoryRouter><ServiceDetailPage service={service} /></MemoryRouter>)
  const reads = () => request.mock.calls.filter(([url]) => String(url) === endpoint)
  await waitFor(() => expect(reads()).toHaveLength(1))
  await screen.findByText(service === "cloudflare" ? /Publication state unavailable/ : "Protocol check unavailable")
  expect(screen.queryByRole("button", { name: retiredButton })).toBeNull()
  expect(screen.queryByRole("link", { name: "Android boot" })).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
  await waitFor(() => expect(reads()).toHaveLength(2))
  expect(request.mock.calls.every(([, options]) => (options?.method ?? "GET") === "GET")).toBe(true)
})

it.each(["external-service", "unknown-service", "not-owned"])("retired or unknown service %s never triggers a host request", service => {
  const fetchMock = vi.fn()
  vi.stubGlobal("fetch", fetchMock)
  render(<MemoryRouter initialEntries={["/services/" + service]}>
    <Routes><Route path="/services/:serviceId" element={<ServiceDetailPage />} /></Routes>
  </MemoryRouter>)
  expect(screen.getByText(/Unknown service. No diagnostics were requested/)).toBeTruthy()
  expect(fetchMock).not.toHaveBeenCalled()
})

it("uses standard SSH action sizes without issuing service or profile mutations", async () => {
  const operationData = {
    version: 1, observedAt: "2026-11-27T02:00:00.000Z",
    agent: { state: "running", pid: 100, uptimeSeconds: 60, sourceSha: null, supportsPause: true },
    ssh: { state: "running", pid: 101, uptimeSeconds: 60, listen: "open", address: "192.168.0.16", port: 8022 },
    intake: "active", current: [], recent: [], claims: 0, results: 0, remoteQueue: "not-checked",
  }
  const fetchMock = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    expect(options?.method ?? "GET").toBe("GET")
    return { ok: true, json: async () => String(input).includes("mode=ssh-connections")
      ? { connections: [], activeSession: null, terminal: { running: false, url: null } }
      : operationData }
  })
  vi.stubGlobal("fetch", fetchMock)
  render(<MemoryRouter>
    <LocalAgentOperationsPanel refreshToken={0} scope="ssh" />
    <SSHConnectionsPanel />
  </MemoryRouter>)
  const restart = await screen.findByRole("button", { name: "Restart SSH" })
  expect(restart.classList.contains("h-8")).toBe(true)
  expect(screen.getByRole("button", { name: "Stop SSH" }).classList.contains("h-8")).toBe(true)
  expect(screen.queryByRole("link", { name: "Open interactive terminal" })).toBeNull()
  const add = screen.getByRole("button", { name: "Add connection" })
  expect(add.classList.contains("h-8")).toBe(true)
  expect((add as HTMLButtonElement).disabled).toBe(true)
  expect(fetchMock.mock.calls.every(call => (call[1]?.method ?? "GET") === "GET")).toBe(true)
})

it.each(["ssh", "agent"] as const)("keeps %s operation cards mounted during the initial read and failure", async scope => {
  let finish!: (value: { ok: boolean }) => void
  const pending = new Promise<{ ok: boolean }>(resolve => { finish = resolve })
  const fetchMock = vi.fn(() => pending)
  vi.stubGlobal("fetch", fetchMock)
  render(<MemoryRouter><LocalAgentOperationsPanel refreshToken={0} scope={scope} /></MemoryRouter>)
  const title = scope === "ssh" ? "Dedicated A8 SSH" : "Local Agent"
  const card = screen.getByText(title).closest('[data-slot="card"]')
  expect(card).toBeTruthy()
  expect(screen.queryByText("Reading A8 service and task state…")).toBeNull()
  expect(screen.getByText("Loading service status").closest('[data-slot="card"]')).toBe(card)
  const taskCard = scope === "agent" ? screen.getByText("Task results").closest('[data-slot="card"]') : null
  if (scope === "agent") expect(taskCard).toBeTruthy()
  await act(async () => { finish({ ok: false }) })
  const error = await screen.findByRole("alert")
  expect(error.closest('[data-slot="card"]')).toBe(card)
  expect(screen.getByText(title).closest('[data-slot="card"]')).toBe(card)
  if (scope === "agent") expect(screen.getByText("Task results").closest('[data-slot="card"]')).toBe(taskCard)
  expect(screen.queryByRole("button", { name: /Start|Stop|Restart/ })).toBeNull()
})

it("reads separate Static, Node and Python inventories without publishing", async () => {
  const nodeId = "node-" + "a".repeat(32)
  const pythonId = "python-" + "a".repeat(32)
  const url = "https://node-fixture.trycloudflare.com"
  const pythonUrl = "https://python-fixture.trycloudflare.com"
  const requests = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    expect(options?.method ?? "GET").toBe("GET")
    if (String(input) === "/api/v1/node-projects/publication") return { ok: true, json: async () => ({
      publications: [{ siteId: nodeId, state: "url-assigned", url, reason: "public-https-verified" }], limit: 8, enabled: true,
    }) }
    if (String(input) === "/api/v1/python-projects/publication") return { ok: true, json: async () => ({
      publications: [{ siteId: pythonId, state: "url-assigned", url: pythonUrl, reason: "public-https-verified" }], limit: 8, enabled: true,
    }) }
    if (String(input) === "/api/v1/sites/publications") return { ok: true, json: async () => ({ publications: [], limit: 8 }) }
    return { ok: false }
  })
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter><ServiceDetailPage service="cloudflare" /></MemoryRouter>)
  await screen.findByText(pythonUrl)
  await screen.findByText(url)
  expect(await screen.findByText("2 active publications")).toBeTruthy()
  expect(screen.getByText("Active tunnels")).toBeTruthy()
  expect(screen.queryByText("0 of 8 active publications")).toBeNull()
  expect(screen.queryByRole("button", { name: "Unpublish" })).toBeNull()
})

it("shows unconfigured SSH with private-LAN settings and no automatic write", async () => {
  const state = { version: 1, addresses: ["192.168.0.16"], installed: true, keysAvailable: true,
    hostKeyAvailable: true, username: "u0_a123", system: "stopped", state: "not-configured",
    address: null, port: 8022, autostart: null, listener: "unverified", keyMode: null, managedKeys: null }
  const fetcher = vi.fn(async () => ({ ok: true, json: async () => state }))
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter><ServiceDetailPage service="ssh" /></MemoryRouter>)
  const save = await screen.findByRole("button", { name: "Save configuration" }) as HTMLButtonElement
  await waitFor(() => expect(save.disabled).toBe(false))
  expect(screen.queryByRole("button", { name: "Start SSH" })).toBeNull()
  expect((screen.getByLabelText("Port") as HTMLInputElement).value).toBe("8022")
  expect(fetcher).toHaveBeenCalledTimes(1)
})


it("blocks a conflicting SSH port while allowing changed settings to be saved", async () => {
  const snapshot = { version: 1, addresses: ["192.168.0.16"], installed: true, keysAvailable: true,
    hostKeyAvailable: true, username: "u0_a123", system: "stopped", state: "stopped",
    address: "192.168.0.16", port: 8022, autostart: false, listener: "open", keyMode: "shared", managedKeys: [] }
  const fetcher = vi.fn(async () => ({ ok: true, json: async () => snapshot }))
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter><ServiceDetailPage service="ssh" /></MemoryRouter>)
  expect(await screen.findByText(/Port 8022 already in use/)).toBeTruthy()
  const save = screen.getByRole("button", { name: "Save configuration" }) as HTMLButtonElement
  const start = screen.getByRole("button", { name: "Start SSH" }) as HTMLButtonElement
  expect(save.disabled).toBe(true)
  expect(start.disabled).toBe(true)
  fireEvent.change(screen.getByLabelText("Port"), { target: { value: "8023" } })
  expect(save.disabled).toBe(false)
  expect(start.disabled).toBe(true)
  expect(fetcher).toHaveBeenCalledTimes(1)
})


it("keeps Termux keys active while preparing a separate PocketHost key set", async () => {
  const snapshot = { version: 1, addresses: ["192.168.0.16"], installed: true, keysAvailable: true,
    hostKeyAvailable: true, username: "u0_a123", system: "stopped", state: "running",
    address: "192.168.0.16", port: 8023, autostart: true, listener: "open", keyMode: "shared",
    managedKeys: [{ fingerprint: "SHA256:fixture", type: "ssh-ed25519", label: "Mac" }] }
  const fetcher = vi.fn(async () => ({ ok: true, json: async () => snapshot }))
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter><ServiceDetailPage service="ssh" /></MemoryRouter>)
  expect(await screen.findByText("Existing Termux keys active")).toBeTruthy()
  expect(screen.getByText("SHA256:fixture")).toBeTruthy()
  const serverCard = screen.getByRole("heading", { name: "SSH Server" }).closest('[data-slot="card"]')
  const keysCard = screen.getByRole("heading", { name: "Public keys" }).closest('[data-slot="card"]')
  expect(serverCard).toBeTruthy()
  expect(keysCard).toBeTruthy()
  expect(keysCard).not.toBe(serverCard)
  expect(screen.getByRole("button", { name: "Stop SSH" }).closest('[data-slot="card"]')).toBe(serverCard)
  expect(screen.getByRole("button", { name: "Disable autostart" }).closest('[data-slot="card"]')).toBe(serverCard)
  expect(screen.getByRole("button", { name: "Add key" }).closest('[data-slot="card"]')).toBe(keysCard)
  expect(screen.queryByLabelText("Port")).toBeNull()
  expect((screen.getByRole("button", { name: "Use PocketHost keys" }) as HTMLButtonElement).disabled).toBe(true)
  expect(fetcher).toHaveBeenCalledTimes(1)
})

it.each(["native", "missing", "rejected", "failed"] as const)("copies SSH command with %s clipboard support", async mode => {
  const snapshot = { version: 1, addresses: ["192.168.0.16"], installed: true, keysAvailable: true,
    hostKeyAvailable: true, username: "u0_a123", system: "stopped", state: "running",
    address: "192.168.0.16", port: 8023, autostart: true, listener: "open", keyMode: "shared", managedKeys: [] }
  const command = "ssh -p 8023 u0_a123@192.168.0.16"
  const fetcher = vi.fn(async () => ({ ok: true, json: async () => snapshot }))
  vi.stubGlobal("fetch", fetcher)
  const writeText = vi.fn(async () => { if (mode === "rejected") throw Error("Clipboard unavailable") })
  const fallback = vi.fn(() => {
    expect(window.getSelection()?.toString()).toBe(command)
    return mode !== "failed"
  })
  const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard")
  const copyDescriptor = Object.getOwnPropertyDescriptor(document, "execCommand")
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: mode === "missing" || mode === "failed" ? undefined : { writeText } })
  Object.defineProperty(document, "execCommand", { configurable: true, value: fallback })
  try {
    render(<MemoryRouter><ServiceDetailPage service="ssh" /></MemoryRouter>)
    fireEvent.click(await screen.findByRole("button", { name: "Copy command" }))
    await screen.findByText(mode === "failed" ? "Copy the command manually." : "Command copied.")
    if (mode === "native" || mode === "rejected") expect(writeText).toHaveBeenCalledWith(command)
    else expect(writeText).not.toHaveBeenCalled()
    if (mode === "native") expect(fallback).not.toHaveBeenCalled()
    else expect(fallback).toHaveBeenCalledWith("copy")
    expect(fetcher).toHaveBeenCalledTimes(1)
  } finally {
    window.getSelection()?.removeAllRanges()
    if (clipboardDescriptor) Object.defineProperty(navigator, "clipboard", clipboardDescriptor)
    else Reflect.deleteProperty(navigator, "clipboard")
    if (copyDescriptor) Object.defineProperty(document, "execCommand", copyDescriptor)
    else Reflect.deleteProperty(document, "execCommand")
  }
})
