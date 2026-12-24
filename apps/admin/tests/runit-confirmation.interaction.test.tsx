import { afterEach, expect, it, vi } from "vitest"
import { cleanup, render, screen, within, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { RunitServiceActions } from "@/app/termux/runit-service-actions"
import { createRunitSourceActions } from "@/app/termux/runit-source-actions"
import type { ConfirmationOptions } from "@/components/action-confirmation"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it("requires the exact archived worker identity and a separate final retirement decision", async () => {
  const name = "saved-worker"
  let retired = false
  const requests = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      retired = true
      return { ok: true, json: async () => ({ changed: true, retired: true, restorable: false, filesRetained: true }) }
    }
    return { ok: true, json: async () => ({ services: [], archived: retired ? [] : [
      { name, template: "heartbeat-worker-v1", identity: "restorable" },
    ] }) }
  })
  vi.stubGlobal("fetch", requests)
  const user = userEvent.setup()
  render(<MemoryRouter><RunitServiceActions /></MemoryRouter>)
  const begin = async () => {
    await user.click(await screen.findByRole("button", { name: "Retire definition" }))
    return within(await screen.findByRole("dialog", { name: "Retire definition" }))
  }
  let dialog = await begin()
  const input = dialog.getByRole("textbox", { name: 'Type "saved-worker" to confirm' })
  const next = dialog.getByRole("button", { name: "Continue" }) as HTMLButtonElement
  expect(next.disabled).toBe(true)
  await user.type(input, "Saved-worker")
  expect(next.disabled).toBe(true)
  await user.clear(input)
  await user.type(input, name)
  expect(next.disabled).toBe(false)
  await user.click(next)
  let final = within(await screen.findByRole("dialog", { name: "Confirm permanent retirement" }))
  expect(requests.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(0)
  await user.click(final.getByRole("button", { name: "Cancel" }))
  dialog = await begin()
  await user.type(dialog.getByRole("textbox"), name)
  await user.click(dialog.getByRole("button", { name: "Continue" }))
  final = within(await screen.findByRole("dialog", { name: "Confirm permanent retirement" }))
  await user.click(final.getByRole("button", { name: "Retire" }))
  await waitFor(() => expect(requests.mock.calls.filter(call => call[1]?.method === "POST").map(call => JSON.parse(String(call[1]?.body)))).toEqual([
    { action: "service-retire", name: "heartbeat-worker-v1", path: name },
  ]))
  await screen.findByText(/retired from registry/)
})

it.each(["python", "node"] as const)("preserves two decisions and pinned SHA for %s source replacement and restore", async language => {
  const name = "source-worker"
  const current = "a".repeat(64), previous = "b".repeat(64)
  const id = "11111111-1111-4111-8111-111111111111"
  const record = {
    name, sourceSha256: current, sourceBytes: 10, observed: "stopped" as const,
    autostart: false, canStartFromLan: false as const, ownerApproval: "not-configured" as const,
    checkedAt: "2026-12-05T05:00:00Z",
  }
  const history = { name, currentSha256: current, execution: "blocked" as const,
    revisions: [{ id, sourceSha256: previous, bytes: 10, savedAt: record.checkedAt }] }
  const confirm = vi.fn<(options: ConfirmationOptions) => Promise<boolean>>()
  const requests = vi.fn<(url: string, init?: RequestInit) => Promise<{ ok: boolean; json: () => Promise<{ changed: boolean; sourceSha256: string; sourceBytes: number; execution: string }> }>>(async () => ({
    ok: true, json: async () => ({ changed: true, sourceSha256: previous, sourceBytes: 10, execution: "blocked" }),
  }))
  vi.stubGlobal("fetch", requests)
  const actions = createRunitSourceActions({
    busy: false, setBusy: vi.fn(), setError: vi.fn(), setDone: vi.fn(), refresh: vi.fn(async () => {}),
    confirm, sourceReview: { ...record, template: "python-source-v1" }, setSourceReview: vi.fn(),
    sourceHistory: history, setSourceHistory: vi.fn(), nodeSourceReview: { ...record, template: "node-source-v1" },
    setNodeSourceReview: vi.fn(), nodeSourceHistory: history, setNodeSourceHistory: vi.fn(),
    pythonReplacement: "print('hello')", nodeReplacement: "console.log('hello')",
  })
  const replace = language === "python" ? actions.replacePythonSource : actions.replaceNodeSource
  const restore = language === "python" ? actions.restorePythonRevision : actions.restoreNodeRevision
  confirm.mockResolvedValueOnce(false)
  await replace()
  expect(confirm).toHaveBeenCalledTimes(1)
  expect(confirm.mock.calls[0][0].expectedText).toBe(name)
  expect(requests).not.toHaveBeenCalled()
  confirm.mockClear().mockResolvedValueOnce(true).mockResolvedValueOnce(false)
  await replace()
  expect(confirm).toHaveBeenCalledTimes(2)
  expect(confirm.mock.calls[1][0].description).toContain(current)
  expect(requests).not.toHaveBeenCalled()
  confirm.mockClear().mockResolvedValueOnce(true).mockResolvedValueOnce(true)
  await restore(history.revisions[0])
  expect(confirm.mock.calls[0][0].expectedText).toBe(name)
  expect(confirm.mock.calls[1][0].description).toContain(previous)
  expect(requests.mock.calls.map(call => JSON.parse(String(call[1]?.body)))).toEqual([
    { action: "service-" + language + "-restore", path: name, name: id, root: current, destination: previous },
  ])
})
