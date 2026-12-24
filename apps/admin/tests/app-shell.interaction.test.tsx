import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

vi.mock("@/config/routes", () => ({
  routes: [{ path: "*", element: <h1>App shell fixture</h1> }],
}))
vi.mock("@/utils/analytics", () => ({ initGTM: vi.fn() }))

import App from "../src/App"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it("uses the shared font utility without an inline font override", async () => {
  vi.stubGlobal("localStorage", {
    getItem: vi.fn(() => null),
    setItem: vi.fn(),
  })
  const fetcher = vi.fn(async (url: string) => {
    expect(url).toBe("/api/v1/panel-auth/status")
    return {
      ok: true,
      json: async () => ({ state: "configured", authenticated: false, localControl: true, loginRequired: false, accessAllowed: true }),
    }
  })
  vi.stubGlobal("fetch", fetcher)
  const { container } = render(<App />)
  const heading = await screen.findByRole("heading", {
    name: "App shell fixture",
  })
  const shell = container.firstElementChild as HTMLElement
  expect(fetcher).toHaveBeenCalled()
  expect(shell.contains(heading)).toBe(true)
  expect(shell.classList.contains("font-sans")).toBe(true)
  expect(shell.classList.contains("antialiased")).toBe(true)
  expect(shell.style.fontFamily).toBe("")
})


it("rejects a stale anonymous LAN access status before rendering the shell route", async () => {
  vi.stubGlobal("localStorage", {
    getItem: vi.fn(() => null),
    setItem: vi.fn(),
  })
  const fetcher = vi.fn(async (url: string) => {
    expect(url).toBe("/api/v1/panel-auth/status")
    return {
      ok: true,
      json: async () => ({ state: "configured", authenticated: false, localControl: false, loginRequired: false, accessAllowed: true }),
    }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<App />)
  const error = await screen.findByRole("alert")
  expect(error.textContent).toBe("Authentication status unavailable.")
  expect(screen.queryByRole("heading", { name: "App shell fixture" })).toBeNull()
  expect(fetcher).toHaveBeenCalled()
})
