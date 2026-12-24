import type { ReactNode } from "react"
import { afterEach, expect, it, vi } from "vitest"
import { act, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import GitHubPage from "@/app/github/page"
import { PanelAuthContext } from "@/app/security/panel-auth-client"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}))
afterEach(() => vi.unstubAllGlobals())

it("keeps checkout and account controls mounted across independent reads", async () => {
  type Reply = { ok: boolean; json: () => Promise<unknown> }
  const replies = new Map<string, (reply: Reply) => void>()
  vi.stubGlobal("fetch", vi.fn((route: string) => new Promise<Reply>(resolve => {
    replies.set(route.split("mode=")[1], resolve)
  })))
  render(<MemoryRouter><GitHubPage /></MemoryRouter>)
  const head = screen.getByText("Local HEAD:")
  const token = screen.getByLabelText("Fine-grained GitHub token")
  await waitFor(() => expect(replies.size).toBe(2))
  await act(async () => { replies.get("github-account")!({ ok: true, json: async () => ({ configured: true, login: "fixture" }) }) })
  expect(screen.getByText("Account: fixture")).toBeTruthy()
  expect(screen.getByLabelText("Fine-grained GitHub token")).toBe(token)
  await act(async () => { replies.get("git-workspace")!({ ok: true, json: async () => ({
    version: 1, mode: "read-only", scope: "running-panel-checkout", observedAt: "2026-12-13T10:00:00Z",
    git: "available", checkout: "clean", branch: "detached", origin: "github", head: "a".repeat(40),
    credentials: "not-checked", remoteConnectivity: "not-checked", operations: "none",
  }) }) })
  expect(head.textContent).toContain("aaaaaaaaaaaa")
  expect(screen.getByLabelText("Fine-grained GitHub token")).toBe(token)
  expect(screen.queryByRole("region", { name: "Termux Boot observation" })).toBeNull()
})

it("shows native GitHub owner data on protected entry but keeps credentials local", async () => {
  const calls = vi.fn(async (route: string) => {
    if (route === "/api/v1/termux-admin?mode=github-account")
      return { ok: true, json: async () => ({ configured: true, login: "fixture" }) }
    if (route === "/api/v1/termux-admin?mode=git-workspace")
      return { ok: true, json: async () => ({
        version: 1, mode: "read-only", scope: "running-panel-checkout", observedAt: "2026-12-20T12:00:00Z",
        git: "available", checkout: "clean", branch: "detached", origin: "github", head: "a".repeat(40),
        credentials: "not-checked", remoteConnectivity: "not-checked", operations: "none",
      }) }
    throw new Error("Unexpected request " + route)
  })
  vi.stubGlobal("fetch", calls)
  const status = { state: "configured", entry: "remote", username: "fixture", authenticated: true, localControl: false, loginRequired: true } as const
  render(<PanelAuthContext.Provider value={{ status, refresh: async () => status }}>
    <MemoryRouter initialEntries={["/github"]}><GitHubPage /></MemoryRouter>
  </PanelAuthContext.Provider>)
  expect(await screen.findByText("Account: fixture")).toBeTruthy()
  expect(await screen.findByText("aaaaaaaaaaaa")).toBeTruthy()
  expect(screen.getByText("Connect or disconnect GitHub on the local panel.")).toBeTruthy()
  expect(screen.getByRole("button", { name: "Test connection" })).toBeTruthy()
  expect(screen.queryByLabelText("Fine-grained GitHub token")).toBeNull()
  expect(calls.mock.calls.map(([url]) => url).sort()).toEqual([
    "/api/v1/termux-admin?mode=git-workspace", "/api/v1/termux-admin?mode=github-account",
  ])
})
