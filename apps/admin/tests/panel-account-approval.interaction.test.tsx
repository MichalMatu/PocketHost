// @vitest-environment jsdom
// @vitest-environment-options {"url":"http://192.168.0.16:18878/security"}
import { afterEach, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { PanelAccountApproval } from "@/app/security/panel-account-approval"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it("only displays the non-secret request ID, waits for approval and submits through the central API", async () => {
  const requestId = "a".repeat(64)
  let approved = false
  let proof = ""
  const calls = vi.fn(async (url: string, options: RequestInit) => {
    const body = JSON.parse(String(options.body))
    if (url.endsWith("/approval")) {
      expect(body.action).toBe("setup")
      expect(body.proof).toMatch(/^[a-f0-9]{64}$/)
      if (proof) expect(body.proof).toBe(proof)
      proof = body.proof
      return { ok: true, json: async () => ({ code: requestId, approved }) }
    }
    expect(url.endsWith("/activate")).toBe(true)
    expect(body).toEqual({ action: "setup", proof, username: "owner", password: "synthetic-password" })
    return { ok: true, json: async () => ({ state: "configured", authenticated: true, username: "owner", localControl: false }) }
  })
  vi.stubGlobal("fetch", calls)
  const refresh = vi.fn(async () => ({ state: "configured" as const, authenticated: true as const, username: "owner", localControl: false }))
  const user = userEvent.setup()
  render(<PanelAccountApproval action="setup" refresh={refresh} />)
  await user.click(screen.getByRole("button", { name: "Create administrator over HTTP" }))
  await waitFor(() => expect((screen.getByLabelText("Request ID") as HTMLInputElement).value).toBe(requestId))
  expect(proof).not.toBe(requestId)
  expect(screen.queryByLabelText("New password")).toBeNull()
  approved = true
  const username = await screen.findByLabelText("Username", {}, { timeout: 5000 })
  await user.type(username, "owner")
  await user.type(screen.getByLabelText("New password"), "synthetic-password")
  await user.type(screen.getByLabelText("Repeat password"), "synthetic-password")
  await user.click(screen.getByRole("button", { name: "Create administrator" }))
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1))
})
