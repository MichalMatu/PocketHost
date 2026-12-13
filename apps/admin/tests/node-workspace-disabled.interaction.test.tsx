import * as React from "react"
import { afterEach, expect, it, vi } from "vitest"
import { screen } from "@testing-library/react"
import { renderWithToast as render } from "./helpers/render-with-toast"
import { MemoryRouter } from "react-router-dom"
vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title, onRefresh, refreshDisabled }: {
    children: React.ReactNode; title?: string; onRefresh?: () => void; refreshDisabled?: boolean
  }) => <>
    {onRefresh && <header><button onClick={onRefresh} disabled={refreshDisabled}>Refresh</button></header>}
    <main>{title && <h1 className="sr-only">{title}</h1>}{children}</main>
  </>,
}))
import ProjectsPage from "@/app/projects/page"

afterEach(() => vi.unstubAllGlobals())

it("keeps disabled Node feedback in the actual catalog and create cards without a token prompt", async () => {
  const requests = vi.fn(async () => ({ ok: false, status: 404 }))
  vi.stubGlobal("fetch", requests)
  const catalog = render(<MemoryRouter initialEntries={["/projects"]}><ProjectsPage /></MemoryRouter>)
  const message = await screen.findByText("Node Hosting is not enabled on this panel.")
  expect(screen.getByRole("region", { name: "Node.js applications" }).contains(message)).toBe(true)
  expect(message.closest('[data-slot="card"]')).toBeTruthy()
  expect(screen.queryByLabelText("Node owner token")).toBeNull()
  expect((screen.getByRole("button", { name: "Add application" }) as HTMLButtonElement).disabled).toBe(true)
  catalog.unmount()
  render(<MemoryRouter initialEntries={["/projects/new"]}><ProjectsPage /></MemoryRouter>)
  const createMessage = await screen.findByText("Node Hosting is not enabled on this panel.")
  expect(screen.getByRole("region", { name: "Create Node.js project" }).contains(createMessage)).toBe(true)
  expect(screen.queryByLabelText("Node owner token")).toBeNull()
  expect((screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(true)
  expect(requests.mock.calls).toHaveLength(2)
})
