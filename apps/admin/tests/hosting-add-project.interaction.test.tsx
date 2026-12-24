import * as React from "react"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title, onRefresh }: { children: React.ReactNode; title?: string; onRefresh?: () => void }) =>
    <main><h1 className="sr-only">{title}</h1>{onRefresh && <button onClick={onRefresh}>Refresh</button>}{children}</main>,
}))

import AddProjectPage from "@/app/hosting/add-project-page"
import { PanelAuthContext as ImportPanelAuthContext } from "@/app/security/panel-auth-client"
import ProjectsPage from "@/app/projects/page"
import SitesPage from "@/app/sites/page"
import { readNodeCreateIntent, clearNodeCreateIntent } from "@/app/projects/state/node-create-intent"

afterEach(() => {
  const pending = readNodeCreateIntent()
  if (pending) expect(clearNodeCreateIntent(pending)).toBe(true)
  expect(readNodeCreateIntent()).toBeNull()
  vi.unstubAllGlobals()
})

function LocationProbe() {
  const location = useLocation()
  return <output>{location.pathname + location.search}</output>
}

it("offers all creation types with no automatic requests", () => {
  const fetcher = vi.spyOn(globalThis, "fetch")
  try {
    render(<MemoryRouter><AddProjectPage /><LocationProbe /></MemoryRouter>)
    expect(screen.getByRole("heading", { level: 1, name: "Add project" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Add website" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Add Node.js application" })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Add Python application" }))
    expect(screen.getByText("/projects/new?runtime=python")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Choose repository" })).toBeTruthy()
    expect(fetcher).not.toHaveBeenCalled()
  } finally {
    fetcher.mockRestore()
  }
})

it("separates the three hosting types from importing a repository", () => {
  render(<MemoryRouter><AddProjectPage /></MemoryRouter>)
  const types = screen.getByRole("region", { name: "Hosting types" })
  expect(types.children).toHaveLength(3)
  for (const name of ["Static website", "Node.js application", "Python application"]) {
    expect(within(types).getByRole("heading", { name })).toBeTruthy()
  }
  expect(within(types).queryByRole("button", { name: "Choose repository" })).toBeNull()
  const importAction = screen.getByRole("button", { name: "Choose repository" })
  expect(importAction.compareDocumentPosition(types) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(screen.getByText("Or choose the hosting type yourself")).toBeTruthy()
  expect(screen.getByRole("heading", { name: "Import from GitHub" })).toBeTruthy()
  expect(screen.getByRole("button", { name: "Choose repository" })).toBeTruthy()
})

it("opens a dedicated GitHub page and returns to the unchanged entry grid", async () => {
  const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ configured: false, login: null }), { status: 200 }),
  )
  try {
    render(<MemoryRouter initialEntries={["/hosting/new"]}><AddProjectPage /><LocationProbe /></MemoryRouter>)
    expect(fetcher).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Choose repository" }))
    expect(screen.getByText("/hosting/new?source=github")).toBeTruthy()
    expect(screen.getByRole("heading", { level: 1, name: "Import from GitHub" })).toBeTruthy()
    expect(screen.queryByRole("heading", { name: "Static website" })).toBeNull()
    await screen.findByText("GitHub not connected")
    expect(fetcher).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole("button", { name: "Add project" }))
    expect(screen.getByRole("heading", { name: "Static website" })).toBeTruthy()
    expect(screen.queryByRole("region", { name: "GitHub repository access" })).toBeNull()
  } finally {
    fetcher.mockRestore()
  }
})

it("explains the next step for each project type before leaving the chooser", () => {
  render(<MemoryRouter><AddProjectPage /></MemoryRouter>)
  const types = within(screen.getByRole("region", { name: "Hosting types" }))
  expect(types.getByText("HTML, CSS and browser JavaScript. Use a template, ZIP or folder.")).toBeTruthy()
  expect(types.getByText("JavaScript server. Start with a draft, then add a ZIP, folder or GitHub source.")).toBeTruthy()
  expect(types.getByText("Python web server. Start with a draft, then review a GitHub source.")).toBeTruthy()
})

it.each([
  { type: "node", markers: ["package.json", "package-lock.json"], review: "Continue to configuration", heading: "Add Node.js application" },
  { type: "python", markers: ["requirements.txt"], review: "Continue to configuration", heading: "Add Python application" },
] as const)("returns from $type setup to the exact GitHub repository, commit and folder without creating", async ({ type, markers, review, heading }) => {
  const commit = "b".repeat(40)
  const link = "https://github.com/fixture/app/tree/" + commit + "/packages/web"
  const account = { configured: true, login: "fixture" }
  const analysisInputs: unknown[] = []
  const mutations: string[] = []
  vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
    const reply = (data: unknown) => ({ ok: true, status: 200, json: async () => data })
    if (url === "/api/v1/termux-admin?mode=github-account") return reply(account)
    if (url === "/api/v1/termux-admin" && options?.method === "POST") {
      const body = JSON.parse(String(options.body))
      if (body.name === "inspect") return reply({ ...account, repositories: [], complete: true })
      if (body.name === "analyze") {
        analysisInputs.push(body)
        return reply({ commit, directory: "packages/web", directories: [], markers, analysis: {
          type, name: null, packageManager: type === "node" ? "npm" : null, declaredManager: null, nodeEngine: null,
          start: null, build: null, locks: [], requirements: [], environmentExample: false, blockers: [],
        } })
      }
    }
    if (options?.method === "POST" && url.includes("preview")) return { ok: false, status: 400 }
    if (options?.method === "POST") mutations.push(url)
    return reply({ accessMode: "trusted-lan", projects: [] })
  }))
  render(<MemoryRouter initialEntries={["/hosting/new?source=github"]}><Routes>
    <Route path="/hosting/new" element={<AddProjectPage />} />
    <Route path="/projects/*" element={<ProjectsPage />} />
  </Routes></MemoryRouter>)
  await screen.findByText("0 accessible")
  fireEvent.click(screen.getByRole("tab", { name: /link/i }))
  fireEvent.change(screen.getByRole("textbox", { name: "Repository URL" }), { target: { value: link } })
  await waitFor(() => expect((screen.getByRole("button", { name: "Review repository" }) as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(screen.getByRole("button", { name: "Review repository" }))
  fireEvent.click(await screen.findByRole("button", { name: review }))
  await screen.findByRole("heading", { name: heading, level: 1 })
  expect(screen.getByText(/packages\/web/)).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "Back to repository" }))
  await screen.findByRole("textbox", { name: "Repository URL" })
  expect((screen.getByRole("textbox", { name: "Repository URL" }) as HTMLInputElement).value).toBe(link)
  expect(analysisInputs).toHaveLength(1)
  await waitFor(() => expect((screen.getByRole("button", { name: "Review repository" }) as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(screen.getByRole("button", { name: "Review repository" }))
  await screen.findByRole("button", { name: review })
  expect(analysisInputs).toEqual(Array(2).fill({ action: "github-account", name: "analyze", path: "fixture/app", destination: commit, root: "packages/web" }))
  expect(mutations).toEqual([])
})

it.each([
  { action: "Add website", direct: "/sites/new", catalog: "Static websites", catalogBack: "Websites" },
  { action: "Add Node.js application", direct: "/projects/new", catalog: "Node.js applications", catalogBack: "Applications" },
  { action: "Add Python application", direct: "/projects/new?runtime=python", catalog: "Python applications", catalogBack: "Applications" },
])("makes $action return to the chooser only when entered from the chooser", async ({ action, direct, catalog, catalogBack }) => {
  const calls = vi.fn(async (url: string, options?: RequestInit) => ({ ok: !options?.method, status: 200,
    json: async () => url === "/api/v1/sites" ? { sites: [] } : { accessMode: "trusted-lan", projects: [] },
  }))
  vi.stubGlobal("fetch", calls)
  const setup = (entry: string) => render(<MemoryRouter initialEntries={[entry]}><Routes>
    <Route path="/hosting/new" element={<AddProjectPage />} />
    <Route path="/projects/*" element={<ProjectsPage />} />
    <Route path="/sites/*" element={<SitesPage />} />
  </Routes></MemoryRouter>)
  const first = setup("/hosting/new")
  fireEvent.click(screen.getByRole("button", { name: action }))
  fireEvent.click(await screen.findByRole("button", { name: "Back to Add project" }))
  expect(screen.getByRole("heading", { name: "Add project", level: 1 })).toBeTruthy()
  first.unmount()
  setup(direct)
  expect(screen.queryByRole("button", { name: "Back to Add project" })).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: catalogBack }))
  expect(screen.getByRole("heading", { name: catalog, level: 1 })).toBeTruthy()
  expect(calls.mock.calls.every(([, options]) => !options?.method)).toBe(true)
})

it.each([false, true])("opens the Node.js catalog after a lost create reply, without enabling a duplicate (refresh first: %s)", async refreshFirst => {
  expect(readNodeCreateIntent()).toBeNull()
  const created = {
    id: "node-" + "a".repeat(32), name: "Maybe created", kind: "node", state: "created",
    runtime: "not-provisioned", activeRelease: null, candidateRelease: null,
    previousCandidate: null, deploymentCount: 0, createdAt: "2026-11-22T10:00:00Z",
  }
  let posted = false
  let reads = 0
  const requests = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === "/api/v1/node-projects" && !options?.method) {
      reads++
      return { ok: true, json: async () => ({ accessMode: "trusted-lan", projects: posted ? [created] : [] }) }
    }
    if (url === "/api/v1/node-projects/" && options?.method === "POST") {
      posted = true
      return { ok: false, status: 503 }
    }
    throw new Error("Unexpected request")
  })
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter initialEntries={["/hosting/new"]}><Routes>
    <Route path="/hosting/new" element={<AddProjectPage />} />
    <Route path="/projects/*" element={<ProjectsPage />} />
  </Routes></MemoryRouter>)
  fireEvent.click(screen.getByRole("button", { name: "Add Node.js application" }))
  fireEvent.change(await screen.findByRole("textbox", { name: "Project name" }), { target: { value: created.name } })
  const create = screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement
  await waitFor(() => expect(create.disabled).toBe(false))
  fireEvent.click(create)
  await screen.findByText("This application may already exist. Check applications before trying again.")
  if (refreshFirst) {
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
    await waitFor(() => expect(reads).toBe(2))
    await waitFor(() => expect((screen.getByRole("button", { name: "Check applications" }) as HTMLButtonElement).disabled).toBe(false))
  }
  expect(create.disabled).toBe(true)
  fireEvent.click(create)
  fireEvent.click(screen.getByRole("button", { name: "Check applications" }))
  await screen.findByRole("link", { name: created.name })
  expect(reads).toBe(refreshFirst ? 3 : 2)
  expect(requests.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1)
  // Reopening the catalog alone must not silently clear the durable lost-reply intent.
  expect(readNodeCreateIntent()?.name).toBe(created.name)
})

it.each([
  ["/hosting/new", "Add project"],
  ["/hosting/new?source=github", "Import from GitHub"],
])("does not load GitHub account controls on protected entry %s", (path, title) => {
  const status = { state: "configured", entry: "remote", username: "fixture", authenticated: true, localControl: false, loginRequired: true } as const
  const fetcher = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected request"))
  try {
    render(<ImportPanelAuthContext.Provider value={{ status, refresh: async () => status }}>
      <MemoryRouter initialEntries={[path]}><AddProjectPage /><LocationProbe /></MemoryRouter>
    </ImportPanelAuthContext.Provider>)
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeTruthy()
    expect(screen.getByText("Available only on the local network.")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Choose repository" })).toBeNull()
    if (path.includes("?")) {
      fireEvent.click(screen.getByRole("button", { name: "Add project" }))
      expect(screen.getByRole("heading", { level: 1, name: "Add project" })).toBeTruthy()
    }
    for (const name of ["Add website", "Add Node.js application", "Add Python application"]) {
      expect(screen.getByRole("button", { name })).toBeTruthy()
    }
    expect(fetcher).not.toHaveBeenCalled()
  } finally {
    fetcher.mockRestore()
  }
})
