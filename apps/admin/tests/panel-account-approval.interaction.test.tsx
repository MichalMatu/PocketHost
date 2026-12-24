// @vitest-environment jsdom
// @vitest-environment-options {"url":"http://192.168.0.16:18878/security"}
import { afterEach, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { PanelAccountApproval } from "@/app/security/panel-account-approval"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it("sets up the first administrator directly, without approval or polling", async () => {
  const calls = vi.fn(async (url: string, options: RequestInit) => {
    expect(url.endsWith("/setup")).toBe(true)
    expect(JSON.parse(String(options.body))).toEqual({ username: "owner", password: "synthetic-password" })
    return { ok: true, json: async () => ({ state: "configured", authenticated: true, username: "owner", localControl: false }) }
  })
  vi.stubGlobal("fetch", calls)
  const refresh = vi.fn(async () => ({ state: "configured" as const, authenticated: true as const, username: "owner", localControl: false }))
  const user = userEvent.setup()
  render(<PanelAccountApproval action="setup" refresh={refresh} />)
  expect(screen.queryByLabelText("Request ID")).toBeNull()
  expect(calls).not.toHaveBeenCalled()
  await user.type(screen.getByLabelText("Username"), "owner")
  await user.type(screen.getByLabelText("New password"), "synthetic-password")
  await user.type(screen.getByLabelText("Repeat password"), "synthetic-password")
  await user.click(screen.getByRole("button", { name: "Create administrator" }))
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1))
  expect(calls).toHaveBeenCalledTimes(1)
})

it("pauses recovery approval polling while hidden, immediately rechecks on return, and cleans up", async () => {
  vi.useFakeTimers()
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible")
  let observations = 0
  const calls = vi.fn(async (url: string, options: RequestInit) => {
    expect(url.endsWith("/approval")).toBe(true)
    const request = JSON.parse(String(options.body))
    expect(request.action).toBe("recover")
    expect(request.proof).toMatch(/^[a-f0-9]{64}$/)
    return { ok: true, json: async () => ({ code: "a".repeat(64), approved: ++observations > 1 }) }
  })
  vi.stubGlobal("fetch", calls)
  const refresh = vi.fn(async () => null)
  try {
    const view = render(<PanelAccountApproval action="recover" refresh={refresh} />)
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Recover account over HTTP" })) })
    expect(calls).toHaveBeenCalledTimes(1)
    expect((screen.getByLabelText("Request ID") as HTMLInputElement).value).toBe("a".repeat(64))
    visibility.mockReturnValue("hidden")
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"))
      await vi.advanceTimersByTimeAsync(9000)
    })
    expect(calls).toHaveBeenCalledTimes(1)
    visibility.mockReturnValue("visible")
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")) })
    expect(calls).toHaveBeenCalledTimes(2)
    expect(screen.getByLabelText("Username")).toBeTruthy()
    expect(JSON.parse(String(calls.mock.calls[0]?.[1].body)).proof).toBe(JSON.parse(String(calls.mock.calls[1]?.[1].body)).proof)
    view.unmount()
    visibility.mockReturnValue("hidden")
    document.dispatchEvent(new Event("visibilitychange"))
    visibility.mockReturnValue("visible")
    document.dispatchEvent(new Event("visibilitychange"))
    await act(async () => { await vi.advanceTimersByTimeAsync(9000) })
    expect(calls).toHaveBeenCalledTimes(2)
    expect(refresh).not.toHaveBeenCalled()
  } finally { visibility.mockRestore(); vi.useRealTimers() }
})
