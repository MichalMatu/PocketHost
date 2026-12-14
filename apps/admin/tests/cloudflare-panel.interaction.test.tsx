import * as React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { CloudflareTunnelPanel } from "@/app/termux/cloudflare-panel"
import { cloudflareTunnelSchema } from "@/lib/cloudflare-tunnel-schema"

const sample = {
  version: 1, mode: "read-only", service: "cloudflared",
  observedAt: "2026-11-13T18:00:00.000Z",
  runit: { state: "running", uptimeSeconds: 90, error: null },
  process: { pid: 98, startTicks: "555", rssMiB: 5,
    identity: "runit-consistent-not-owned" },
  config: { state: "ok", tunnelDeclared: true, credentialsFileDeclared: true,
    ingress: [{ hostname: "site.example.com", backend: "http" }], truncated: false, error: null },
  connections: { state: "unverified", reason: "runit-is-not-tunnel-connection-proof",
    lastEvent: "registered" },
  logs: { state: "ok", events: [{ kind: "registered", timestamp: null }], error: null },
  notice: "external-protected-no-lifecycle-control",
}
afterEach(() => vi.unstubAllGlobals())
describe("Cloudflare Tunnel protected read-only panel", () => {
  it("shows real observed state and sanitized route without controls", async () => {
    const fetcher = vi.fn(async () => ({ ok: true, json: async () => sample }))
    vi.stubGlobal("fetch", fetcher)
    const { container } = render(<MemoryRouter><CloudflareTunnelPanel /></MemoryRouter>)
    expect(container.querySelector("[data-content-loading]")).toBeTruthy()
    await screen.findByText("site.example.com")
    expect(container.querySelector("[data-content-loading]")).toBeNull()
    expect(screen.getByText(/PID 98/)).toBeTruthy()
    expect(screen.getByText(/Unverified · last log event: registered/)).toBeTruthy()
    expect(screen.queryByRole("button", { name: /restart/i })).toBeNull()
    expect(screen.queryByRole("link", { name: "Packages & Software" })).toBeNull()
    expect(screen.getByText("site.example.com").closest("details")).toBeNull()
    expect(fetcher.mock.calls[0]?.[0]).toBe("/api/v1/termux-admin?mode=cloudflare-diagnostics")
    expect(fetcher.mock.calls[0]?.[1]?.method).toBe("GET")
  })
  it("retains verified content during refresh and removes it after failure", async () => {
    let finish!: (value: { ok: boolean }) => void
    const pending = new Promise<{ ok: boolean }>(resolve => { finish = resolve })
    const fetcher = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => sample })
      .mockReturnValueOnce(pending)
    vi.stubGlobal("fetch", fetcher)
    const { rerender } = render(<CloudflareTunnelPanel refreshToken={0} />)
    const original = await screen.findByText("site.example.com")
    rerender(<CloudflareTunnelPanel refreshToken={1} />)
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2))
    expect(screen.getByText("site.example.com")).toBe(original)
    expect(screen.getByRole("status").getAttribute("aria-busy")).toBe("true")
    await act(async () => { finish({ ok: false }) })
    const feedback = await screen.findByText("Cloudflare Tunnel diagnostics unavailable.")
    expect(feedback.getAttribute("role")).toBe("status")
    expect(feedback.classList.contains("text-destructive")).toBe(false)
    expect(screen.queryByText("site.example.com")).toBeNull()
  })
  it("keeps an unused local connector compact", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({
      ...sample, binary: { state: "available" },
      runit: { state: "stopped", uptimeSeconds: null, error: null }, process: null,
      config: { state: "unavailable", tunnelDeclared: null, credentialsFileDeclared: null, ingress: [], truncated: false, error: "not-found" },
      connections: { ...sample.connections, lastEvent: "none" },
      logs: { state: "unavailable", events: [], error: "not-found" },
    }) })))
    render(<CloudflareTunnelPanel />)
    expect(await screen.findByText("Local connector not configured")).toBeTruthy()
    expect(screen.queryByText(/Config diagnostic:/)).toBeNull()
    expect(screen.queryByText(/Log diagnostic:/)).toBeNull()
  })
  it("makes unavailable observations explicit", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false })))
    render(<CloudflareTunnelPanel />)
    const feedback = await screen.findByText("Cloudflare Tunnel diagnostics unavailable.")
    expect(feedback.getAttribute("role")).toBe("status")
    expect(feedback.classList.contains("text-destructive")).toBe(false)
    expect(screen.queryByText("site.example.com")).toBeNull()
  })
  it("rejects secret fields and fictional connected assertions", () => {
    expect(() => cloudflareTunnelSchema.parse({ ...sample, token: "secret" })).toThrow()
    expect(() => cloudflareTunnelSchema.parse({ ...sample,
      connections: { ...sample.connections, state: "connected" } })).toThrow()
  })
})
