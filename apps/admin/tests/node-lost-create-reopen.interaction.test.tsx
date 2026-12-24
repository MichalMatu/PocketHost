import * as React from "react"
import { afterEach, expect, it, vi } from "vitest"
import { fireEvent, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, useLocation } from "react-router-dom"
import { renderWithToast as render } from "./helpers/render-with-toast"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title }: { children: React.ReactNode; title?: string }) =>
    <main><h1>{title}</h1>{children}</main>,
}))

import ProjectsPage from "@/app/projects/page"
import { clearNodeCreateIntent, nodeCreateIntentKey, readNodeCreateIntent } from "@/app/projects/state/node-create-intent"

const created = {
  id: "node-" + "a".repeat(32), name: "New Node", kind: "node", state: "created",
  runtime: "not-provisioned", activeRelease: null, candidateRelease: null,
  previousCandidate: null, deploymentCount: 0, createdAt: "2026-11-22T10:00:00Z",
}
afterEach(() => {
  const intent = readNodeCreateIntent()
  if (intent) clearNodeCreateIntent(intent)
  vi.restoreAllMocks()
  sessionStorage.removeItem(nodeCreateIntentKey)
  vi.unstubAllGlobals()
})
function RouteProbe() {
  const location = useLocation()
  return <output data-testid="actual-route">{location.pathname}</output>
}

it.each([false, true])("preserves recovery after remount with storage-write-denied=%s", async (writeDenied) => {
  let deniedWrites = 0
  if (writeDenied) {
    const actual = sessionStorage
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => actual.getItem(key),
      setItem: (key: string, value: string) => {
        if (key === nodeCreateIntentKey) {
          deniedWrites++
          throw new Error("Synthetic storage write denied")
        }
        actual.setItem(key, value)
      },
      removeItem: (key: string) => actual.removeItem(key),
      clear: () => actual.clear(),
      key: (index: number) => actual.key(index),
      get length() { return actual.length },
    })
  }
  let posts = 0
  let reads = 0
  const committed: typeof created[] = []
  const requests = vi.fn(async (url: RequestInfo | URL, options?: RequestInit) => {
    const path = String(url)
    if (path === "/api/v1/termux-admin?mode=hosting-security")
      return { ok: true, json: async () => ({ configured: true, authorized: true, mode: "trusted-lan", selectedMode: "trusted-lan", policyValid: true, nodeEnabled: true, pythonEnabled: true, localControl: true, restartRequired: false }) }
    if (path === "/api/v1/node-projects" && !options?.method) {
      reads++
      const projects = [...committed]
      return { ok: true, json: async () => ({ projects, accessMode: "trusted-lan" }) }
    }
    if (path === "/api/v1/node-projects/" && options?.method === "POST") {
      posts++
      committed.push({ ...created, id: "node-" + (posts === 1 ? "a" : "b").repeat(32) })
      throw new Error("synthetic lost response after committed server create")
    }
    throw new Error("Unexpected endpoint " + path)
  })
  vi.stubGlobal("fetch", requests)
  const mount = () => render(<MemoryRouter initialEntries={["/projects/new"]}><ProjectsPage /><RouteProbe /></MemoryRouter>)
  const first = mount()
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText("Project name"), "New Node")
  const firstCreate = screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement
  await waitFor(() => expect(firstCreate.disabled).toBe(false))
  fireEvent.click(firstCreate)
  await screen.findByText("This application may already exist. Check applications before trying again.")
  expect(firstCreate.disabled).toBe(true)
  expect(posts).toBe(1)
  expect(committed.map(p => p.id)).toEqual([created.id])
  expect(readNodeCreateIntent()?.name).toBe("New Node")
  if (writeDenied) {
    expect(deniedWrites, "Storage-denial fixture must actually exercise the failed write").toBe(1)
    expect(sessionStorage.getItem(nodeCreateIntentKey)).toBeNull()
  }
  first.unmount()
  const reopened = mount()
  await waitFor(() => expect(reads).toBeGreaterThanOrEqual(2))
  await screen.findByText("This application may already exist. Check applications before trying again.")
  const input = await screen.findByLabelText("Project name") as HTMLInputElement
  const create = screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement
  expect(input.value).toBe("New Node")
  expect(create.disabled).toBe(true)
  fireEvent.click(create)
  expect(posts, "Reopen must not issue a second POST").toBe(1)
  await user.click(screen.getByRole("button", { name: "Check applications" }))
  await waitFor(() => expect(screen.getByTestId("actual-route").textContent).toBe("/projects"))
  const recovered = await screen.findByText("New Node", { exact: true })
  const link = recovered.closest("a")
  expect(link?.getAttribute("href")).toBe("/projects/" + created.id)
  await user.click(link!)
  await waitFor(() => expect(screen.getByTestId("actual-route").textContent).toBe("/projects/" + created.id))
  await waitFor(() => expect(readNodeCreateIntent()).toBeNull())
  expect(sessionStorage.getItem(nodeCreateIntentKey)).toBeNull()
  expect(posts).toBe(1)
  expect(committed.map(p => p.id)).toEqual([created.id])
  reopened.unmount()
  mount()
  await user.type(await screen.findByLabelText("Project name"), "Different project")
  await waitFor(() => expect((screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(false))
  expect(posts).toBe(1)
})
