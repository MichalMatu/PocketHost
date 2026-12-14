import * as React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import { ControlPlanePanel } from "@/app/termux/control-plane-panel"
import { controlPlaneSchema } from "@/lib/control-plane-schema"

const sample = {
  version: 1, mode: "read-only", observedAt: "2026-11-13T20:00:00.000Z",
  localAgent: {
    runit: { state: "running", uptimeSeconds: 120, error: null },
    intake: "stop-absent", claims: 4, spooled: 3, unspooledClaims: 1,
    orphanSpools: 0, lastResult: "done", lastResultAt: "2026-11-13T20:00:00.000Z",
    publication: "not-checked",
  },
  pocketHost: {
    runit: { state: "running", uptimeSeconds: 120, error: null },
    watch: { state: "running", uptimeSeconds: 120, error: null },
    owner: { state: "verified", pid: 98, startTicks: "555",
      markerSha: "a".repeat(40), gatewaySha: "a".repeat(40),
      markerAgreement: "match", checkoutSha: "b".repeat(40),
      checkoutClean: true, revision: "mismatch", reason: null,
      revisionEvidence: { state: "ancestor", changedFiles: 12,
        areas: { adminUI: 12, hostBackend: 0, tests: 0, docs: 0, other: 0 } } },
    updateReadiness: "hold-manual-review", restart: "blocked",
  },
  notice: "no-lifecycle-authority",
}
afterEach(() => vi.unstubAllGlobals())
describe("S4 Local Agent and PocketHost source panel", () => {
  it("shows source mismatch with no operation buttons", async () => {
    render(<ControlPlanePanel data={controlPlaneSchema.parse(sample)} loading={false} error={false} />)
    expect(await screen.findByText("mismatch")).toBeTruthy()
    expect(screen.getByText(/Recorded startup SHA:/)).toBeTruthy()
    expect(screen.queryByText(/Gateway marker SHA:/)).toBeNull()
    expect(screen.getByText(/Owner records: match/)).toBeTruthy()
    expect(screen.getByText(/Files changed: 12/)).toBeTruthy()
    expect(screen.getByText(/Git history: ancestor/)).toBeTruthy()
    for (const [label, value] of [["Claims", "4"], ["Results", "3"], ["Missing spools", "1"], ["Orphan spools", "0"]]) {
      expect(screen.getByText(label).parentElement?.textContent).toBe(label + value)
    }
    expect(screen.getByText("done")).toBeTruthy()
    expect(screen.getByText(/remote delivery and loaded JavaScript not verified/)).toBeTruthy()
    expect(screen.getByText(/Never auto-replay/)).toBeTruthy()
    expect(screen.queryByRole("button", { name: /restart|start|stop/i })).toBeNull()
    expect(screen.queryByRole("button")).toBeNull()
  })
  it("keeps mismatched gateway evidence visible", () => {
    const data = controlPlaneSchema.parse(sample)
    data.pocketHost.owner.markerAgreement = "mismatch"
    data.pocketHost.owner.gatewaySha = "c".repeat(40)
    render(<ControlPlanePanel data={data} loading={false} error={false} />)
    expect(screen.getByText(/Gateway marker SHA:/)).toBeTruthy()
    expect(screen.getByText(/Owner records: mismatch/)).toBeTruthy()
  })
  it("handles an unavailable API safely", async () => {
    render(<ControlPlanePanel data={null} loading={false} error={true} />)
    const feedback = await screen.findByText("Control-plane diagnostics unavailable.")
    expect(feedback.getAttribute("role")).toBe("status")
    expect(feedback.classList.contains("text-destructive")).toBe(false)
    expect(screen.queryByRole("alert")).toBeNull()
    expect(screen.queryByText(/PID 98/)).toBeNull()
  })
  it("rejects secret fields and invented agent health or restart grants", () => {
    expect(() => controlPlaneSchema.parse({ ...sample, token: "secret" })).toThrow()
    expect(() => controlPlaneSchema.parse({
      ...sample, localAgent: { ...sample.localAgent, intake: "healthy" },
    })).toThrow()
    expect(() => controlPlaneSchema.parse({
      ...sample, pocketHost: { ...sample.pocketHost, restart: "allowed" },
    })).toThrow()
  })
})
