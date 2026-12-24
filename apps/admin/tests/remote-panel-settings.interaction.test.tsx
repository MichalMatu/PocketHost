import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { PanelAuthContext, type PanelAuthStatus } from "@/app/security/panel-auth-client"
import { PanelAccountCard } from "@/app/security/panel-account-card"
import { RemotePanelSettings } from "@/app/security/remote-panel-settings"
import { toast } from "@/components/ui/toast"

const owner = { state: "configured", authenticated: true, username: "fixture", localControl: false } as const
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
function subject(status: PanelAuthStatus) {
  render(<PanelAuthContext.Provider value={{ status, refresh: async () => status }}>
    <RemotePanelSettings />
  </PanelAuthContext.Provider>)
}
it("shows only the pilot address and links without a request or publication action", async () => {
  const fetcher = vi.fn()
  vi.stubGlobal("fetch", fetcher)
  subject(owner)
  expect(screen.getByLabelText("Panel address")).toHaveProperty("value", "https://panel.dlugostoi.pl")
  expect(screen.queryByLabelText("Cloudflare domain")).toBeNull()
  expect(screen.queryByRole("button", { name: "Enable remote access" })).toBeNull()
  expect(screen.getByRole("link", { name: "Open Cloudflare" }).getAttribute("href")).toBe("https://dash.cloudflare.com/")
  const writeText = vi.fn(async () => {})
  const notify = vi.spyOn(toast, "add")
  const descriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard")
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } })
  try {
    fireEvent.click(screen.getByRole("button", { name: "Copy panel address" }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("https://panel.dlugostoi.pl"))
    await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: "Address copied.", type: "success" })))
    expect(screen.queryByText("Address copied.")).toBeNull()
  } finally {
    if (descriptor) Object.defineProperty(navigator, "clipboard", descriptor)
    else Reflect.deleteProperty(navigator, "clipboard")
  }
  expect(fetcher).not.toHaveBeenCalled()
  expect(screen.queryByRole("link", { name: "Open remote panel" })).toBeNull()
})
it("does not display the local setup from a remote session", () => {
  subject({ ...owner, entry: "remote", loginRequired: true })
  expect(screen.queryByText("Remote access")).toBeNull()
})

it("keeps passwords off the page and clears the dialog on cancel", async () => {
  const request = vi.fn()
  vi.stubGlobal("fetch", request)
  render(<PanelAuthContext.Provider value={{ status: owner, refresh: async () => owner }}>
    <PanelAccountCard />
  </PanelAuthContext.Provider>)
  const open = screen.getByRole("button", { name: "Change password" })
  expect(screen.queryByLabelText("Current password")).toBeNull()
  fireEvent.click(open)
  const modal = within(await screen.findByRole("dialog", { name: "Change password" }))
  fireEvent.change(modal.getByLabelText("Current password"), { target: { value: "fixture-current-value" } })
  fireEvent.change(modal.getByLabelText("New password"), { target: { value: "fixture-new-value" } })
  fireEvent.change(modal.getByLabelText("Repeat password"), { target: { value: "fixture-mismatch" } })
  fireEvent.click(modal.getByRole("button", { name: "Change password" }))
  expect(modal.getByText("Enter matching passwords of 12–128 UTF-8 bytes.")).toBeTruthy()
  expect(request).not.toHaveBeenCalled()
  fireEvent.click(modal.getByRole("button", { name: "Cancel" }))
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  fireEvent.click(open)
  const reopened = within(await screen.findByRole("dialog", { name: "Change password" }))
  expect(reopened.getByLabelText("Current password")).toHaveProperty("value", "")
  expect(reopened.getByLabelText("New password")).toHaveProperty("value", "")
  expect(reopened.queryByText("Enter matching passwords of 12–128 UTF-8 bytes.")).toBeNull()
  expect(request).not.toHaveBeenCalled()
})
