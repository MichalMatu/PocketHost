import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { PanelAuthGate } from "@/app/security/panel-auth-gate"
import { RemotePanelSignOut } from "@/app/security/remote-panel-sign-out"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const remote = { state: "configured", entry: "remote", username: "fixture", authenticated: true, localControl: false, loginRequired: true }
const signedOut = { state: "configured", entry: "remote", authenticated: false, localControl: false, loginRequired: true }
const reply = (value: unknown) => ({ ok: true, json: async () => value })

it("signs out through the existing protected session and returns to the ordinary sign-in", async () => {
  let observation: unknown = remote
  const fetcher = vi.fn(async (url: string, _init?: RequestInit) => {
    if (url === "/api/v1/panel-auth/status") return reply(observation)
    if (url === "/api/v1/panel-auth/logout") { observation = signedOut; return reply(signedOut) }
    throw new Error("Unexpected request: " + url)
  })
  vi.stubGlobal("fetch", fetcher)
  render(<PanelAuthGate><p>Protected workspace</p><RemotePanelSignOut /></PanelAuthGate>)
  const button = await screen.findByRole("button", { name: "Sign out" })
  fireEvent.click(button)
  fireEvent.click(button)
  expect(await screen.findByRole("button", { name: "Sign in" })).toBeTruthy()
  expect(screen.queryByText("Protected workspace")).toBeNull()
  expect(screen.queryByText("Forgot password?")).toBeNull()
  const writes = fetcher.mock.calls.filter(([url]) => url.endsWith("/logout"))
  expect(writes).toHaveLength(1)
  expect(writes[0]?.[1]).toMatchObject({ method: "POST", credentials: "same-origin", headers: { "X-PocketHost-Intent": "panel-auth" } })
})

it("does not add the extra control to the existing local account workflow", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => reply({ state: "configured", authenticated: true, localControl: true, username: "fixture" })))
  render(<PanelAuthGate><p>Local workspace</p><RemotePanelSignOut /></PanelAuthGate>)
  expect(await screen.findByText("Local workspace")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull()
})
