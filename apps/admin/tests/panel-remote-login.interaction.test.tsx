import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { PanelAuthGate } from "@/app/security/panel-auth-gate"

const root = "/api/v1/panel-auth"
const remote = { state: "configured", entry: "remote", localControl: false, loginRequired: true }
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const ok = (body: object) => ({ ok: true, json: async () => body })

it("uses the existing English sign-in and keeps password recovery local", async () => {
  let authenticated = false
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === root + "/login") {
      expect(init?.credentials).toBe("same-origin")
      expect(JSON.parse(String(init?.body))).toEqual({ username: "fixture", password: "synthetic-only" })
      authenticated = true
    } else {
      expect(url).toBe(root + "/status")
    }
    return ok({ ...remote, authenticated, ...(authenticated ? { username: "fixture" } : {}) })
  })
  vi.stubGlobal("fetch", fetcher)
  render(<PanelAuthGate><p>Fixture workspace</p></PanelAuthGate>)
  await screen.findByRole("button", { name: "Sign in" })
  expect(screen.queryByRole("button", { name: "Forgot password?" })).toBeNull()
  expect(screen.queryByText("Fixture workspace")).toBeNull()
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "fixture" } })
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "synthetic-only" } })
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }))
  expect(await screen.findByText("Fixture workspace")).toBeTruthy()
})

it("preserves local account recovery for configured users", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ok({ state: "configured", authenticated: false, localControl: false })))
  render(<PanelAuthGate><p>Fixture workspace</p></PanelAuthGate>)
  expect(await screen.findByRole("button", { name: "Forgot password?" })).toBeTruthy()
})
