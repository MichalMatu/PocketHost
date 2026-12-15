import * as React from "react"
import { afterEach, expect, it, vi } from "vitest"
import { screen, waitFor, within } from "@testing-library/react"
import { renderWithToast as render } from "./helpers/render-with-toast"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}))
import SitesPage from "@/app/sites/page"

const id = "site-" + "a".repeat(32)
const revision = "c".repeat(64)
const site = {
  id, name: "Last owned site", kind: "static-site", state: "stopped", port: 19080,
  activeRelease: null, previousRelease: null, canRollback: false, pid: null, startTicks: null,
  fileCount: 0, bytes: 0, releases: 0, memoryBytes: null, uptimeSeconds: null,
  healthy: null, history: [],
}
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function setup(mode: "success" | "uncertain" | "running" | "stale" = "success") {
  let sites: Record<string, unknown>[] = [mode === "running" ? {
    ...site, state: "running", activeRelease: "r-" + "b".repeat(32),
    releases: 1, pid: 123, startTicks: "456", uptimeSeconds: 1,
  } : site]
  const requests = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    if (String(input) === "/api/v1/sites" && !options?.method)
      return { ok: true, json: async () => ({ sites }) }
    if (String(input) === "/api/v1/sites/" + id + "/project-deletion-review" && !options?.method)
      return { ok: true, json: async () => ({ id, kind: "static", name: site.name, layout: "provisioned",
        revision, scopes: [{ scope: "project", entries: 2, bytes: 42 }], entries: 2, bytes: 42, state: "reviewed-stopped" }) }
    if (String(input) === "/api/v1/sites/" + id + "/retirement-revision" && !options?.method)
      return { ok: true, json: async () => ({ revision }) }
    if (String(input) === "/api/v1/sites/" + id + "/archive" && options?.method === "POST") {
      expect(options.headers).toMatchObject({ "X-PocketHost-Intent": "owned-sites" })
      expect(JSON.parse(String(options.body))).toEqual({ approved: true, expectedRevision: revision })
      sites = []
      return { ok: true, json: async () => ({ archived: id, revision }) }
    }
    if (String(input) === "/api/v1/sites/" + id + "/delete-project" && options?.method === "DELETE") {
      expect(options.headers).toMatchObject({ "X-PocketHost-Intent": "owned-sites" })
      expect(JSON.parse(String(options.body))).toEqual({ approved: true, name: site.name, expectedRevision: revision })
      if (mode === "uncertain") return { ok: false, status: 409 }
      if (mode !== "stale") sites = []
      return { ok: true, json: async () => ({ deleted: id, revision }) }
    }
    throw new Error("Unexpected request")
  })
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter initialEntries={["/sites?site=" + id]}><SitesPage /></MemoryRouter>)
  return { requests }
}

it("removes the final site only after confirmation and inventory readback", async () => {
  const { requests } = setup()
  const user = userEvent.setup()
  await user.click(await screen.findByRole("tab", { name: "Settings" }))
  await screen.findByRole("button", { name: "Delete permanently" })
  await user.click(screen.getByRole("button", { name: "Delete permanently" }))
  await user.click(within(await screen.findByRole("dialog", { name: "Delete project permanently" })).getByRole("button", { name: "Cancel" }))
  expect(requests.mock.calls.filter(([, opts]) => opts?.method === "DELETE")).toHaveLength(0)
  await waitFor(() => expect((screen.getByRole("button", { name: "Delete permanently" }) as HTMLButtonElement).disabled).toBe(false))
  await user.click(screen.getByRole("button", { name: "Delete permanently" }))
  const dialog = within(await screen.findByRole("dialog", { name: "Delete project permanently" }))
  const confirm = dialog.getByRole("button", { name: "Delete permanently" }) as HTMLButtonElement
  expect(confirm.disabled).toBe(true)
  await user.type(dialog.getByRole("textbox"), site.name)
  await user.click(confirm)
  await screen.findByText("No static sites yet.")
  expect(screen.queryByRole("button", { name: "Delete permanently" })).toBeNull()
  await waitFor(() => expect(screen.queryByText("Website details")).toBeNull())
  expect(requests.mock.calls.filter(([, opts]) => opts?.method === "DELETE")).toHaveLength(1)
})

it("disables deletion for a running site", async () => {
  const { requests } = setup("running")
  await userEvent.setup().click(await screen.findByRole("tab", { name: "Settings" }))
  const button = await screen.findByRole("button", { name: "Delete permanently" }) as HTMLButtonElement
  expect(button.disabled).toBe(true)
  expect(requests.mock.calls.every(([, opts]) => !opts?.method)).toBe(true)
})

it.each(["uncertain", "stale"] as const)("blocks writes after %s removal", async mode => {
  const { requests } = setup(mode)
  const user = userEvent.setup()
  await user.click(await screen.findByRole("tab", { name: "Settings" }))
  await user.click(await screen.findByRole("button", { name: "Delete permanently" }))
  const dialog = within(await screen.findByRole("dialog", { name: "Delete project permanently" }))
  const confirm = dialog.getByRole("button", { name: "Delete permanently" }) as HTMLButtonElement
  expect(confirm.disabled).toBe(true)
  await user.type(dialog.getByRole("textbox"), site.name)
  await user.click(confirm)
  await screen.findByText("Site removal unconfirmed. Refresh the owned inventory before retrying.")
  await waitFor(() => {
    const button = screen.queryByRole("button", { name: "Delete permanently" }) as HTMLButtonElement | null
    expect(!button || button.disabled).toBe(true)
  })
  expect(requests.mock.calls.filter(([, opts]) => opts?.method === "DELETE")).toHaveLength(1)
})

it("archives the stopped site only after revision review and confirmation", async () => {
  const { requests } = setup()
  const user = userEvent.setup()
  await user.click(await screen.findByRole("tab", { name: "Settings" }))
  await user.click(await screen.findByRole("button", { name: "Archive project" }))
  const dialog = within(await screen.findByRole("dialog", { name: "Archive project" }))
  expect(requests.mock.calls.filter(([, opts]) => opts?.method === "POST")).toHaveLength(0)
  await user.click(dialog.getByRole("button", { name: "Archive" }))
  await screen.findByText("No static sites yet.")
  expect(requests.mock.calls.filter(([, opts]) => opts?.method === "POST")).toHaveLength(1)
})
