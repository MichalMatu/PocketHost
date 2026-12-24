import * as React from "react"
import { cleanup, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"
import ProjectsPage from "@/app/projects/page"
import { PanelAuthContext } from "@/app/security/panel-auth-client"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title }: { children: React.ReactNode; title?: string }) =>
    <main><h1>{title}</h1>{children}</main>,
}))

vi.mock("@/app/projects/python/python-source-review", () => ({
  PythonSourceReview: ({ project, enabled }: { project: { id: string }; enabled: boolean }) =>
    React.createElement("div", { "data-testid": "source-review", "data-project": project.id, "data-enabled": String(enabled) }),
}))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it("cold-loads the named Python project's Source tab from a protected direct link", async () => {
  const id = "python-" + "d".repeat(32)
  const base = {
    schema: 1, id, kind: "python", name: "Deep link Python project",
    createdAt: "2026-12-19T00:00:00Z", state: "not-provisioned", port: null,
    candidateRelease: "r-" + "b".repeat(32), activeRelease: null, lastGoodRelease: null, previousGoodRelease: null,
  }
  const status = { state: "configured", entry: "remote", username: "fixture", authenticated: true, localControl: false, loginRequired: true } as const
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    expect(url).toBe("/api/v1/python-projects/")
    expect(init?.method ?? "GET").toBe("GET")
    return { ok: true, json: async () => ({
      accessMode: "protected",
      projects: [{ ...base, id: "python-" + "e".repeat(32), name: "Other Python project" }, base],
    }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<PanelAuthContext.Provider value={{ status, refresh: async () => status }}>
    <MemoryRouter initialEntries={["/projects?runtime=python&project=" + id + "&tab=source"]}>
      <ProjectsPage />
    </MemoryRouter>
  </PanelAuthContext.Provider>)
  expect(await screen.findByText("Deep link Python project")).toBeTruthy()
  expect(screen.getByRole("tab", { name: "Source" }).getAttribute("aria-selected")).toBe("true")
  expect(screen.getByRole("tab", { name: "Deployments" }).getAttribute("aria-selected")).toBe("false")
  expect(screen.queryByText("Other Python project")).toBeNull()
  expect(screen.getByText("Available only on the local network.").getAttribute("role")).toBe("status")
  expect(screen.queryByTestId("source-review")).toBeNull()
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual(["/api/v1/python-projects/"])
})
