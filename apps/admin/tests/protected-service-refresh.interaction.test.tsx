import * as React from "react"
import { afterEach, expect, it, vi } from "vitest"
import { act, cleanup, render, screen, waitFor } from "@testing-library/react"
import { ProtectedServicePanel } from "@/app/termux/protected-services-panel"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const sample = (service: "sshd" | "mosquitto") => ({
  version: 1, mode: "read-only", service, observedAt: "2026-12-03T01:00:00Z",
  runit: { state: "running", uptimeSeconds: 90, error: null },
  process: { pid: service === "sshd" ? 98 : 99, startTicks: "555", rssMiB: 5,
    identity: "runit-consistent-not-owned" },
  health: { state: "unverified", reason: "runit-is-not-application-health-proof" },
  config: { state: "ok", scope: "direct-file-not-effective-runtime", settings: [],
    truncated: false, error: null },
  logs: { state: "ok", events: [], error: null },
  notice: "external-protected-no-lifecycle-control",
})
const probe = { version: 1, checkedAt: "2026-12-03T01:00:00Z", reason: "mqtt-connack", state: "ready" }
const response = (value: unknown) => ({ ok: true, json: async () => value })

it("retains same-service observations while pending and clears invalid data on failure", async () => {
  let finish!: (value: { ok: boolean }) => void
  const pending = new Promise<{ ok: boolean }>(resolve => { finish = resolve })
  const fetcher = vi.fn().mockResolvedValueOnce(response(sample("sshd"))).mockReturnValueOnce(pending)
  vi.stubGlobal("fetch", fetcher)
  const { rerender, container } = render(<ProtectedServicePanel service="sshd" refreshToken={0} />)
  expect(container.querySelector("[data-content-loading]")).toBeTruthy()
  const original = await screen.findByText(/PID 98/)
  expect(container.querySelector("[data-content-loading]")).toBeNull()
  rerender(<ProtectedServicePanel service="sshd" refreshToken={1} />)
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2))
  expect(screen.getByText(/PID 98/)).toBe(original)
  expect(screen.getByRole("status").getAttribute("aria-busy")).toBe("true")
  await act(async () => { finish({ ok: false }) })
  const feedback = await screen.findByText("SSH / sshd diagnostics unavailable.")
  expect(feedback.getAttribute("role")).toBe("status")
  expect(feedback.classList.contains("text-destructive")).toBe(false)
  expect(screen.queryByText(/PID 98/)).toBeNull()
})

it("does not display another service's snapshot and retains prior MQTT probe while refreshing", async () => {
  let finish!: (value: { ok: boolean }) => void
  const pending = new Promise<{ ok: boolean }>(resolve => { finish = resolve })
  let refreshing = false
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith("ssh-diagnostics")) return response(sample("sshd"))
    if (url.endsWith("mqtt-diagnostics")) return response(sample("mosquitto"))
    if (url.endsWith("mqtt-loopback-health")) return refreshing ? pending : response(probe)
    throw Error("Unexpected request")
  })
  vi.stubGlobal("fetch", fetcher)
  const { rerender } = render(<ProtectedServicePanel service="sshd" />)
  await screen.findByText(/PID 98/)
  rerender(<ProtectedServicePanel service="mosquitto" />)
  expect(screen.queryByText(/PID 98/)).toBeNull()
  const original = await screen.findByText("Ready · CONNACK")
  await screen.findByText(/PID 99/)
  refreshing = true
  rerender(<ProtectedServicePanel service="mosquitto" refreshToken={1} />)
  await waitFor(() => expect(original.getAttribute("aria-busy")).toBe("true"))
  expect(screen.getByText("Ready · CONNACK")).toBe(original)
  await act(async () => { finish({ ok: false }) })
  await screen.findByText("Protocol check unavailable")
  expect(screen.queryByText("Ready · CONNACK")).toBeNull()
})
