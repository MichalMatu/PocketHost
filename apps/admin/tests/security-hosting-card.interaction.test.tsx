import type { ReactNode } from "react"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, expect, it, vi } from "vitest"
import SecurityPage from "@/app/security/page"
import { PanelAuthContext } from "@/app/security/panel-auth-client"
import type { HostingSecurity } from "@/app/security/hosting-session"

const services = vi.hoisted(() => ({ read: vi.fn(), select: vi.fn() }))

vi.mock("@/app/security/hosting-session", () => ({
  refreshHostingSecurity: services.read,
  selectHostingPolicy: services.select,
  useHostingOwnerToken: () => "",
}))
vi.mock("@/components/layouts/standard-page-layout", () => ({
  StandardPageLayout: ({ children, onRefresh, refreshDisabled }: {
    children: ReactNode
    onRefresh: () => void
    refreshDisabled: boolean
  }) => (
    <main>
      <button type="button" onClick={onRefresh} disabled={refreshDisabled}>Refresh</button>
      {children}
    </main>
  ),
}))
vi.mock("@/components/workspace-navigation", () => ({ WorkspaceNavigation: () => null }))
vi.mock("@/app/security/panel-account-card", () => ({ PanelAccountCard: () => null }))
vi.mock("@/app/security/remote-panel-settings", () => ({ RemotePanelSettings: () => null }))
vi.mock("@/app/security/hosting-owner-unlock", () => ({ HostingOwnerUnlock: () => null }))

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

it.each(["local", "remote"] as const)("shows a hosting warning and hides the healthy card on %s entry", async (entry) => {
  const account = {
    state: "configured" as const,
    authenticated: true as const,
    entry,
    localControl: entry === "local",
    loginRequired: true,
    username: "fixture-owner",
  }
  const healthy: HostingSecurity = {
    mode: "protected",
    selectedMode: "protected",
    policyValid: true,
    configured: true,
    authorized: true,
    nodeEnabled: true,
    pythonEnabled: true,
    localControl: entry === "local",
    restartRequired: false,
  }
  services.read.mockResolvedValueOnce({ ...healthy, restartRequired: true }).mockResolvedValueOnce(healthy)
  const network = vi.fn()
  vi.stubGlobal("fetch", network)
  const user = userEvent.setup()
  render(
    <PanelAuthContext.Provider value={{ status: account, refresh: vi.fn(async () => account) }}>
      <SecurityPage />
    </PanelAuthContext.Provider>,
  )
  expect(await screen.findByRole("heading", { name: "Hosting access" })).toBeTruthy()
  expect(screen.getByText(/panel restart required/i)).toBeTruthy()
  await user.click(screen.getByRole("button", { name: "Refresh" }))
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Hosting access" })).toBeNull())
  expect(services.read).toHaveBeenCalledTimes(2)
  expect(services.select).not.toHaveBeenCalled()
  expect(network).not.toHaveBeenCalled()
})
