import type { ReactNode } from "react"
import { afterEach, expect, it, vi } from "vitest"
import { act, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import GitHubPage from "@/app/github/page"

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
