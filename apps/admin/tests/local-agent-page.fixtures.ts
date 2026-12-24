import { vi } from "vitest"

export const controlPlane = {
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
export const logs = {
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
export const setup = {
  state: "not-prepared", version: null, sourceSha: null, service: "unverified",
  binding: null,
  legacyBinding: { repository: "fixture/private-transport", branch: "agent-control",
    hostId: "fixture-host", installationId: "fixture-installation" }, retention: null,
}
export const rawEntry = "2026-11-20_15:00:00.123456 [CMD] TOKEN=exact-secret command=echo raw\n"
export function mockFetch() {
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
