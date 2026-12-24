import { cleanup, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, expect, it, vi } from "vitest"
import { PanelAccountCard } from "@/app/security/panel-account-card"
import { PanelAuthContext } from "@/app/security/panel-auth-client"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it("keeps local sign-in separate and opens password fields only in the dialog", async () => {
  const account = {
    state: "configured" as const,
    authenticated: true as const,
    localControl: true,
    username: "fixture-owner",
  }
  const network = vi.fn()
  const refresh = vi.fn(async () => account)
  vi.stubGlobal("fetch", network)
  const user = userEvent.setup()
  render(
    <PanelAuthContext.Provider value={{ status: account, refresh }}>
      <PanelAccountCard />
    </PanelAuthContext.Provider>,
  )
  expect(screen.getByText(/require sign-in on this device/i)).toBeTruthy()
  expect(screen.queryByLabelText("Current password")).toBeNull()

  await user.click(screen.getByRole("button", { name: "Change password" }))
  const dialog = await screen.findByRole("dialog", { name: "Change password" })
  for (const label of ["Current password", "New password", "Repeat password"]) {
    const field = within(dialog).getByLabelText(label) as HTMLInputElement
    expect(field.type).toBe("password")
    expect(field.value).toBe("")
  }
  expect((within(dialog).getByRole("button", { name: "Change password" }) as HTMLButtonElement).disabled).toBe(true)

  await user.keyboard("{Escape}")
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Change password" })).toBeNull())
  expect(screen.queryByLabelText("Current password")).toBeNull()
  expect(network).not.toHaveBeenCalled()
  expect(refresh).not.toHaveBeenCalled()
})
