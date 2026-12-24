import * as React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title, composition, onRefresh, refreshDisabled }: {
    children: React.ReactNode; title?: string; composition?: string
    onRefresh?: () => void; refreshDisabled?: boolean
  }) => <>
    <header>{onRefresh && <button onClick={onRefresh} disabled={refreshDisabled}>Refresh</button>}</header>
    <main data-composition={composition}>{title && <h1 className="sr-only">{title}</h1>}{children}</main>
  </>,
}))

import RunitServicesPage from "@/app/services/runit-page"
import { PanelAuthContext } from "@/app/security/panel-auth-client"

afterEach(() => vi.unstubAllGlobals())

describe("Runit route composition", () => {
  it("keeps lifecycle and autostart in one service inventory", async () => {
    const request = vi.fn(async (url: string, options?: RequestInit) => {
      expect(url).toBe("/api/v1/termux-admin?mode=services")
      expect(options?.method).toBe("GET")
      return { ok: true, json: async () => ({ services: [{ name: "test-worker", registered: true, protected: false, control: "standalone", identity: "verified", identityReason: "run-sha-attested", template: "heartbeat-worker-v1", state: "stopped", enabled: false }], archived: [] }) }
    })
    vi.stubGlobal("fetch", request)
    const { container } = render(<MemoryRouter><RunitServicesPage /></MemoryRouter>)
    expect(container.querySelector("[data-content-loading]")).toBeTruthy()
    const manage = await screen.findByText("Manage test-worker")
    expect(container.querySelector("[data-content-loading]")).toBeNull()
    expect(screen.queryByRole("button", { name: "Add Service" })).toBeNull()
    expect(screen.queryByLabelText("Add standalone service")).toBeNull()
    expect(screen.getByRole("table", { name: "Runit service inventory" })).toBeTruthy()
    fireEvent.click(manage)
    expect(screen.getByRole("button", { name: "Start" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Enable autostart" })).toBeTruthy()
    expect(request.mock.calls).toHaveLength(1)
    expect(request.mock.calls[0]?.[1]?.method).toBe("GET")
    const navigation = screen.getByRole("navigation", { name: "Termux sections" })
    expect(navigation.previousElementSibling).toBe(screen.getByRole("heading", { level: 1 }))
    expect(screen.getByRole("link", { name: "Runit", exact: true }).getAttribute("aria-current")).toBe("page")
    const contentCard = screen.getByRole("heading", { level: 2, name: "Runit services" }).closest('[data-slot="card"]')
    expect(navigation.nextElementSibling).toBe(contentCard)
    expect(navigation.closest('[data-slot="card"]')).toBeNull()
    expect(screen.getAllByRole("navigation")).toHaveLength(1)
    expect(screen.queryByRole("link", { name: "Diagnostics", exact: true })).toBeNull()
    expect(screen.queryByRole("navigation", { name: "Diagnostics sections" })).toBeNull()
    expect(navigation.querySelectorAll('[aria-current="page"]')).toHaveLength(1)
    expect(screen.getByRole("link", { name: "Processes" }).getAttribute("href")).toBe("/termux/diagnostics/processes")
    expect(screen.queryByRole("navigation", { name: "Service sections" })).toBeNull()
    expect(screen.queryByRole("link", { name: "Android boot" })).toBeNull()
  })
  it("uses one compact table for delegated and protected services", async () => {
    const delegated = { name: "project-worker", registered: true, protected: false,
      control: "delegated", state: "running", enabled: false,
      project: { id: "node-" + "a".repeat(32), name: "Project" } }
    const protectedService = { name: "sshd", registered: false, protected: true,
      control: "read-only", identity: "reserved", state: "stopped", enabled: false }
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({
      services: [delegated, protectedService], archived: [],
    }) })))
    render(<MemoryRouter><RunitServicesPage /></MemoryRouter>)
    const name = await screen.findByText("Project")
    expect(screen.queryByText("project-worker")).toBeNull()
    expect(name.getAttribute("title")).toBe("project-worker")
    expect(screen.queryByText("No standalone services.")).toBeNull()
    const table = screen.getByRole("table", { name: "Runit service inventory" })
    expect(within(table).getAllByRole("columnheader").map(cell => cell.textContent)).toEqual(["Service", "Status", "Autostart", "Module"])
    expect(within(table).getAllByRole("row")).toHaveLength(3)
    const row = name.closest("tr")!
    expect(within(row).getAllByRole("cell").map(cell => cell.textContent)).toEqual(["Project", "Running", "Off", "Node.js"])
    expect(within(table).getByText("sshd").closest("tr")?.textContent).toContain("Stopped")
    expect(screen.queryByText("Protected and discovered services")).toBeNull()
    expect(screen.queryByText("Read-only.")).toBeNull()
    expect(screen.queryByRole("button", { name: "Add Service" })).toBeNull()
    expect(screen.getByRole("link", { name: "Open owning project" })).toBeTruthy()
    expect(screen.queryByText("Node project: Project")).toBeNull()
    expect(screen.queryByText("Managed by owning project.")).toBeNull()
  })
  it("shares the inventory and locks lifecycle and toolbar during manual health reads", async () => {
    const worker = { name: "test-worker", registered: true, protected: false,
      control: "standalone", identity: "verified", identityReason: "run-sha-attested",
      template: "heartbeat-worker-v1", state: "stopped", enabled: false }
    const replies: Array<(response: { ok: boolean; json: () => Promise<unknown> }) => void> = []
    const requests = vi.fn(async (url: string, options?: RequestInit) => {
      expect(options?.method ?? "GET").toBe("GET")
      if (url.endsWith("mode=services")) return { ok: true, json: async () => ({ services: [worker], archived: [] }) }
      expect(url).toBe("/api/v1/termux-admin?mode=service-health&name=test-worker")
      return new Promise<{ ok: boolean; json: () => Promise<unknown> }>(resolve => replies.push(resolve))
    })
    vi.stubGlobal("fetch", requests)
    render(<MemoryRouter><RunitServicesPage /></MemoryRouter>)
    fireEvent.click(await screen.findByText("Manage test-worker"))
    expect(requests.mock.calls).toHaveLength(1)
    fireEvent.click(screen.getByRole("button", { name: "Inspect health" }))
    await waitFor(() => expect(replies).toHaveLength(1))
    const refresh = screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement
    const start = screen.getByRole("button", { name: "Start" }) as HTMLButtonElement
    expect(refresh.disabled).toBe(true)
    expect(start.disabled).toBe(true)
    fireEvent.click(refresh)
    fireEvent.click(start)
    expect(requests.mock.calls).toHaveLength(2)
    await act(async () => replies[0]({ ok: false, json: async () => ({}) }))
    await screen.findByText(/Health observation refused or unavailable/)
    await waitFor(() => expect(refresh.disabled).toBe(false))
    expect(start.disabled).toBe(false)
    expect(requests.mock.calls.filter(call => call[0].endsWith("mode=services"))).toHaveLength(1)
  })
  it("uses one toolbar refresh, blocks overlapping reads and keeps GET-only inventory", async () => {
    const replies: Array<(response: { ok: boolean; json: () => Promise<unknown> }) => void> = []
    const requests = vi.fn((url: string, options?: RequestInit) => {
      expect(url).toBe("/api/v1/termux-admin?mode=services")
      expect(options?.method).toBe("GET")
      return new Promise<{ ok: boolean; json: () => Promise<unknown> }>(resolve => replies.push(resolve))
    })
    vi.stubGlobal("fetch", requests)
    render(<MemoryRouter><RunitServicesPage /></MemoryRouter>)
    const refresh = screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement
    expect(refresh.closest("header")).toBeTruthy()
    expect(screen.getAllByRole("button", { name: /Refresh/ })).toHaveLength(1)
    expect(screen.getByRole("main").getAttribute("data-composition")).toBe("standard")
    expect(screen.getByRole("heading", { level: 1 }).className).toBe("sr-only")
    expect(screen.getByRole("heading", { level: 2, name: "Runit services" }).closest('[data-slot="card"]')).toBeTruthy()
    await waitFor(() => expect(replies).toHaveLength(1))
    expect(refresh.disabled).toBe(true)
    await act(async () => replies[0]({ ok: true, json: async () => ({ services: [], archived: [] }) }))
    await waitFor(() => expect(refresh.disabled).toBe(false))
    fireEvent.click(refresh)
    expect(refresh.disabled).toBe(true)
    await waitFor(() => expect(replies).toHaveLength(2))
    expect(refresh.disabled).toBe(true)
    fireEvent.click(refresh)
    expect(replies).toHaveLength(2)
    await act(async () => replies[1]({ ok: false, json: async () => ({}) }))
    await screen.findByText("Runit unavailable")
    await waitFor(() => expect(refresh.disabled).toBe(false))
    expect(requests.mock.calls.every(call => call[1]?.method === "GET")).toBe(true)
  })
})


it("links separately managed services to their owning screens without generic lifecycle controls", async () => {
  const names = ["cloudflared", "mosquitto", "pockethost-local-agent"];
  const services = names.map(name => ({ name, registered: false, protected: true, control: "read-only", identity: "unregistered", identityReason: "no-enrollment", state: "stopped", enabled: false }));
  services.push({ name: "pockethost-ssh", registered: true, protected: false, control: "delegated", identity: "verified", identityReason: "run-sha-attested", state: "running", enabled: true });
  const request = vi.fn(async () => ({ ok: true, json: async () => ({ services, archived: [] }) }));
  vi.stubGlobal("fetch", request);
  render(<MemoryRouter><RunitServicesPage /></MemoryRouter>);
  for (const [name, path] of [["Open Cloudflare", "/services/cloudflare"], ["Open MQTT", "/services/mqtt"], ["Open Local Agent", "/local-agent"], ["Open SSH", "/services/ssh"]]) {
    const target = await screen.findByRole("link", { name });
    expect(target.getAttribute("href")).toBe(path);
    expect(target.classList.contains("min-h-9")).toBe(true);
  }
  expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Review Projects" })).toBeNull();
  expect(screen.queryByText("Managed separately; generic controls blocked.")).toBeNull();
  expect(screen.getByRole("table", { name: "Runit service inventory" })).toBeTruthy();
  expect(screen.getByLabelText("Runit service counts").textContent).toContain("1 running");
  expect(request).toHaveBeenCalledTimes(1);
});

it("keeps Runit local-only from protected entry", () => {
  const status = { state: "configured", entry: "remote", username: "fixture", authenticated: true, localControl: false, loginRequired: true } as const
  const request = vi.fn()
  vi.stubGlobal("fetch", request)
  render(<PanelAuthContext.Provider value={{ status, refresh: async () => status }}><MemoryRouter><RunitServicesPage /></MemoryRouter></PanelAuthContext.Provider>)
  expect(screen.getByRole("navigation", { name: "Termux sections" })).toBeTruthy()
  expect(screen.queryByRole("table", { name: "Runit service inventory" })).toBeNull()
  expect(screen.getByText("Available only on the local network.")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Refresh" })).toBeNull()
  expect(request).not.toHaveBeenCalled()
})
