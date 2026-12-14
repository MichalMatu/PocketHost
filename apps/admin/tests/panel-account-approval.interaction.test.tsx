// @vitest-environment jsdom
// @vitest-environment-options {"url":"http://192.168.0.16:18878/security"}
import { afterEach, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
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
