// @vitest-environment jsdom
// @vitest-environment-options {"url":"http://192.168.0.16:18878/security"}
import { afterEach, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { PanelAuthGate } from "@/app/security/panel-auth-gate"
import { PanelAccountCard } from "@/app/security/panel-account-card"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const base = "/api/v1/panel-auth"
const signedOut = { state: "configured", authenticated: false, localControl: false }
const signedIn = { ...signedOut, authenticated: true, username: "owner" }

it("does not render protected content before login; unconfigured shows immediate setup", async () => {
  let complete: ((value: unknown) => void) | undefined
  vi.stubGlobal("fetch", vi.fn(() => new Promise(resolve => { complete = resolve })))
  render(<PanelAuthGate><p>Protected workspace</p><PanelAccountCard /></PanelAuthGate>)
  expect(screen.queryByText("Protected workspace")).toBeNull()
  await waitFor(() => expect(complete).toBeDefined())
  complete?.({ ok: true, json: async () => ({ ...signedOut, state: "unconfigured", localControl: true }) })
  await screen.findByRole("button", { name: "Create administrator" })
  expect(screen.queryByText("Protected workspace")).toBeNull()
  expect(screen.queryByLabelText("Request ID")).toBeNull()
})

it("does not allow LAN setup or stale LAN development access", async () => {
  const calls = vi.fn(async () => ({ ok: true, json: async () => ({ ...signedOut, state: "unconfigured" }) }))
  vi.stubGlobal("fetch", calls)
  render(<PanelAuthGate><p>Protected workspace</p><PanelAccountCard /></PanelAuthGate>)
  await screen.findByText("Complete administrator setup on the PocketHost device.")
  expect(screen.queryByRole("button", { name: "Create administrator" })).toBeNull()
  expect(screen.queryByText("Protected workspace")).toBeNull()
  calls.mockImplementation(async () => ({ ok: true, json: async () => ({
    ...signedOut, loginRequired: false, accessAllowed: true,
  }) }))
  window.dispatchEvent(new Event("focus"))
  await screen.findByText("Authentication status unavailable.")
  expect(screen.queryByText("Protected workspace")).toBeNull()
})

it("signs in through the central API, verifies the session, and signs out", async () => {
  let authenticated = false
  let accepted = false
  const calls = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === base + "/status") return { ok: true, json: async () => authenticated ? signedIn : signedOut }
    if (url === base + "/login") {
      if (!accepted) return { ok: false, status: 401 }
      authenticated = true
      return { ok: true, json: async () => signedIn }
    }
    if (url === base + "/logout") {
      authenticated = false
      return { ok: true, json: async () => signedOut }
    }
    throw new Error("Unexpected request " + String(options?.method))
  })
  vi.stubGlobal("fetch", calls)
  const user = userEvent.setup()
  render(<PanelAuthGate><p>Protected workspace</p><PanelAccountCard /></PanelAuthGate>)
  await user.type(await screen.findByLabelText("Username"), "owner")
  await user.type(screen.getByLabelText("Password"), "synthetic-fixture-password")
  await user.click(screen.getByRole("button", { name: "Sign in" }))
  await screen.findByText("Sign-in refused.")
  expect(screen.queryByText("Protected workspace")).toBeNull()
  accepted = true
  await user.type(screen.getByLabelText("Password"), "synthetic-fixture-password")
  await user.click(screen.getByRole("button", { name: "Sign in" }))
  await screen.findByText("Protected workspace")
  expect(screen.queryByLabelText("Owner token")).toBeNull()
  expect(screen.queryByRole("button", { name: "Disable login" })).toBeNull()
  await user.click(screen.getByRole("button", { name: "Sign out" }))
  await screen.findByLabelText("Username")
  expect(screen.queryByText("Protected workspace")).toBeNull()
})

it("fails closed on unavailable or invalid account state", async () => {
  const calls = vi.fn(async () => ({ ok: false, status: 503 }))
  vi.stubGlobal("fetch", calls)
  const user = userEvent.setup()
  render(<PanelAuthGate><p>Protected workspace</p></PanelAuthGate>)
  await screen.findByText("Authentication status unavailable.")
  expect(screen.queryByText("Protected workspace")).toBeNull()
  calls.mockImplementation(async () => ({ ok: true, status: 200, json: async () => ({
    ...signedOut, state: "invalid",
  }) }))
  await user.click(screen.getByRole("button", { name: "Retry" }))
  await screen.findByText("Account storage requires local review.")
  expect(screen.queryByText("Protected workspace")).toBeNull()
})

it("disables login only after confirmation and restores the login screen without deleting the account", async () => {
  const localSignedOut = { ...signedOut, localControl: true }
  const development = { ...localSignedOut, loginRequired: false, accessAllowed: true }
  let state: unknown = { ...signedIn, localControl: true }
  const calls = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === base + "/status") return { ok: true, json: async () => state }
    if (url === base + "/login-required") {
      const { required } = JSON.parse(String(options?.body))
      state = required ? localSignedOut : development
      return { ok: true, json: async () => state }
    }
    throw new Error("Unexpected request")
  })
  vi.stubGlobal("fetch", calls)
  const user = userEvent.setup()
  render(<PanelAuthGate><p>Protected workspace</p><PanelAccountCard /></PanelAuthGate>)
  await user.click(await screen.findByRole("button", { name: "Disable login" }))
  await screen.findByRole("dialog")
  expect(calls.mock.calls.filter(([url]) => url.endsWith("/login-required"))).toHaveLength(0)
  await user.click(screen.getByRole("button", { name: "Cancel" }))
  await user.click(screen.getByRole("button", { name: "Disable login" }))
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Disable login" }))
  await screen.findByRole("button", { name: "Enable login" })
  expect(screen.getByText("Protected workspace")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull()
  await user.click(screen.getByRole("button", { name: "Enable login" }))
  await screen.findByRole("button", { name: "Sign in" })
  expect(screen.queryByText("Protected workspace")).toBeNull()
})
