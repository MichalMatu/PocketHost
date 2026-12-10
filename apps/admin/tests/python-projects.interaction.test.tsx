import * as React from "react"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title }: { children: React.ReactNode; title?: string }) =>
    <main><h1>{title}</h1>{children}</main>,
}))

import ProjectsPage from "@/app/projects/page"

afterEach(() => vi.unstubAllGlobals())

it("creates Python projects through their own API and confirms the catalog before success", async () => {
  const id = "python-" + "a".repeat(32)
  const identity = { schema: 1, id, name: "Python fixture", kind: "python", createdAt: "2026-12-10T00:00:00Z", candidateRelease: null }
  let created = false
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    expect(url).toBe("/api/v1/python-projects/")
    if (options?.method === "POST") {
      expect(options.headers).toMatchObject({ "X-PocketHost-Intent": "owned-python-project" })
      expect(JSON.parse(String(options.body))).toEqual({ name: identity.name })
      created = true
      return { ok: true, status: 201, json: async () => ({ project: identity }) }
    }
    return { ok: true, status: 200, json: async () => ({
      accessMode: "trusted-lan",
      projects: created ? [{ ...identity, state: "not-provisioned", port: null,
        activeRelease: null, lastGoodRelease: null, previousGoodRelease: null }] : [],
    }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects/new?runtime=python"]}><ProjectsPage /></MemoryRouter>)
  fireEvent.change(screen.getByRole("textbox", { name: "Project name" }), { target: { value: identity.name } })
  await waitFor(() => expect((screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(screen.getByRole("button", { name: "Create project" }))
  await screen.findByText(identity.name)
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
  expect(screen.queryByText("Node.js applications")).toBeNull()
})

it("shows disabled Python hosting without sending writes or loading Node hosting", async () => {
  const fetcher = vi.fn(async () => ({ ok: false, status: 404 }))
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={["/projects/new?runtime=python"]}><ProjectsPage /></MemoryRouter>)
  await screen.findByRole("alert")
  expect((screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(true)
  expect(fetcher).toHaveBeenCalledTimes(1)
})

it("reviews pinned Python source without staging or running it", async () => {
  const id = "python-" + "c".repeat(32)
  const selection = { repository: "fixture/python", commit: "a".repeat(40), directory: "" }
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === "/api/v1/python-projects/github/preview") {
      expect(options?.method).toBe("POST")
      expect(JSON.parse(String(options?.body))).toEqual(selection)
      return { ok: true, status: 200, json: async () => ({ preview: {
        ...selection, paths: ["server.py", "requirements.txt"], bytes: 42, frontendBuild: null,
        plan: { entrypoints: ["server.py"], entrypoint: "server.py", requirementsFiles: ["requirements.txt"],
          requirementsFile: "requirements.txt", frontend: null, issues: [] },
      } }) }
    }
    expect(url).toBe("/api/v1/python-projects/")
    return { ok: true, status: 200, json: async () => ({ accessMode: "trusted-lan", projects: [{
      schema: 1, id, name: "Python fixture", kind: "python", createdAt: "2026-12-10T00:00:00Z",
      candidateRelease: null, state: "not-provisioned", port: null,
      activeRelease: null, lastGoodRelease: null, previousGoodRelease: null,
    }] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter initialEntries={[{ pathname: "/projects", search: "?runtime=python&project=" + id,
    state: selection }]}><ProjectsPage /></MemoryRouter>)
  const button = await screen.findByRole("button", { name: "Review Python source" })
  fireEvent.click(button)
  await screen.findByText("server.py")
  expect(screen.getByText("requirements.txt")).toBeTruthy()
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
})
