import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { NodeLifecycleActions } from "@/app/projects/node-lifecycle-actions"
import { HostingRecoveryPanel } from "@/app/hosting/hosting-recovery-panel"
import type { RecoveryKind, RecoverySettings } from "@/app/hosting/hosting-recovery-client"

vi.mock("@/app/use-hosting-toast", () => ({ useHostingToast: () => () => {} }))
afterEach(() => vi.unstubAllGlobals())

it.each([
  ["static", "site", "sites", "owned-sites"],
  ["node", "node", "node-projects", "owned-node-project"],
  ["python", "python", "python-projects", "owned-python-project"],
] as const)("saves independent %s settings once and verifies the revision", async (kind, prefix, root, intent) => {
  const id = prefix + "-" + "a".repeat(32)
  let settings: RecoverySettings = { desired: "stopped", revision: 0, restoreOnBoot: false,
    restartOnCrash: false, pending: false, attempts: 0, lastAttemptAtMs: null }
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    expect(url).toBe("/api/v1/" + root + "/" + id + "/recovery-settings")
    if (options?.method === "POST") {
      expect((options.headers as Record<string, string>)["X-PocketHost-Intent"]).toBe(intent)
      expect(JSON.parse(String(options.body))).toEqual({ expectedRevision: 0, restoreOnBoot: true, restartOnCrash: false })
      settings = { ...settings, restoreOnBoot: true, revision: 1 }
    }
    return { ok: true, json: async () => ({ recovery: settings }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<HostingRecoveryPanel kind={kind} id={id} readable enabled refreshVersion={0} runtimeRevision="" />)
  const boot = await screen.findByRole("checkbox", { name: "Start after device restart" }) as HTMLInputElement
  expect(boot.checked).toBe(false)
  expect(boot.closest("label")?.classList.contains("min-h-10")).toBe(true)
  fireEvent.click(boot)
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(0)
  fireEvent.click(screen.getByRole("button", { name: "Save autostart settings" }))
  await waitFor(() => expect(fetcher.mock.calls).toHaveLength(3))
  await waitFor(() => expect((screen.getByRole("button", { name: "Save autostart settings" }) as HTMLButtonElement).disabled).toBe(true))
  expect(boot.checked).toBe(true)
  expect(settings.desired).toBe("stopped")
})

it("does not replay a rejected write and requires a fresh read", async () => {
  const kind: RecoveryKind = "node"
  const settings = { desired: "running", revision: 4, restoreOnBoot: false,
    restartOnCrash: false, pending: false, attempts: 0, lastAttemptAtMs: null }
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => options?.method === "POST"
    ? { ok: false, status: 409 } : { ok: true, json: async () => ({ recovery: settings }) })
  vi.stubGlobal("fetch", fetcher)
  render(<HostingRecoveryPanel kind={kind} id={"node-" + "a".repeat(32)} readable enabled refreshVersion={0} runtimeRevision="" />)
  fireEvent.click(await screen.findByRole("checkbox", { name: "Restart after application crash" }))
  fireEvent.click(screen.getByRole("button", { name: "Save autostart settings" }))
  await screen.findByRole("button", { name: "Read settings again" })
  expect(screen.queryByRole("checkbox")).toBeNull()
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
  fireEvent.click(screen.getByRole("button", { name: "Read settings again" }))
  await screen.findByRole("checkbox", { name: "Restart after application crash" })
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
})

it("offers a single checked Start for the stopped Node release", async () => {
  const onAction = vi.fn()
  const release = "r-" + "a".repeat(32)
  render(<NodeLifecycleActions compact direct approved={false} onApprove={() => {}} disabled={false}
    runtime={{ state: "stopped", desired: "running", activeRelease: release, lastGoodRelease: release,
      previousGoodRelease: null, port: 19300, history: [] }} onAction={onAction} />)
  fireEvent.click(screen.getByRole("button", { name: "Check and start", exact: true }))
  expect(onAction).toHaveBeenCalledTimes(1)
  expect(onAction.mock.calls[0]?.[0]).toBe("start")
  expect(screen.queryByRole("dialog")).toBeNull()
})
