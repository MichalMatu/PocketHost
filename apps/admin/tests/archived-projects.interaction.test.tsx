import { afterEach, expect, it, vi } from "vitest"
import { act, cleanup, render as renderInDom, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { ArchivedProjects } from "../src/app/hosting/archived-projects"

const render = (ui: Parameters<typeof renderInDom>[0]) => renderInDom(ui, { wrapper: MemoryRouter })

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const staticId = "site-" + "a".repeat(32)
const nodeId = "node-" + "b".repeat(32)
const pythonId = "python-" + "c".repeat(32)
const revision = "d".repeat(64)
const createdAt = "2026-12-10T00:00:00Z"
const site = { id: staticId, name: "Website", createdAt, revision, port: 19080, activeRelease: null, releases: 0 }
const node = { id: nodeId, kind: "node", name: "Node fixture", createdAt, layout: "draft", state: "retained" }
const python = { id: pythonId, kind: "python", name: null, createdAt: null, layout: "unknown", state: "needs-review" }

function setup() {
  let staticRows = [site], nodeRows = [node]
  const snapshot = "e".repeat(64)
  let captured = false
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const send = (data: unknown) => ({ ok: true, json: async () => data })
    if (url === "/api/v1/sites/archived") return send({ archives: staticRows })
    if (url === "/api/v1/node-projects/archived") return send({ archives: nodeRows })
    if (url === "/api/v1/python-projects/archived") return send({ archives: [python] })
    if (url === "/api/v1/sites/" + staticId + "/restore-archive" && init?.method === "POST") {
      expect(JSON.parse(String(init.body))).toEqual({ approved: true, expectedRevision: revision })
      staticRows = []
      return send({ site: { id: staticId, name: site.name, state: "stopped", pid: null } })
    }
    if (url === "/api/v1/sites") return send({ sites: [{ id: staticId, name: site.name }] })
    if (url === "/api/v1/node-projects/" + nodeId + "/project-backups") {
      if (init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({ approved: true, archived: true })
        captured = true
        return send({ projectId: nodeId, snapshot, scope: "full-project", bytes: 42 })
      }
      return send({ enabled: true, snapshots: captured ? [{ projectId: nodeId, snapshot, time: createdAt, scope: "full-project" }] : [] })
    }
    if (url === "/api/v1/node-projects/" + nodeId + "/deletion-review") return send({
      id: nodeId, kind: "node", name: node.name, layout: "draft", revision,
      scopes: [{ scope: "archive", entries: 1, bytes: 42 }], entries: 1, bytes: 42, state: "reviewed-retained",
    })
    if (url === "/api/v1/node-projects/" + nodeId + "/delete-archive" && init?.method === "DELETE") {
      expect(JSON.parse(String(init.body))).toEqual({ approved: true, name: node.name, expectedRevision: revision })
      nodeRows = []
      return send({ deleted: nodeId, revision })
    }
    throw new Error("Unexpected request " + url)
  })
  vi.stubGlobal("fetch", mock)
  return mock
}

it("lists all runtimes, blocks unknown archive, and restores exact site stopped", async () => {
  const mock = setup()
  const user = userEvent.setup()
  render(<ArchivedProjects refreshVersion={0} />)
  await screen.findByText("Website")
  expect(screen.getByText("Needs review")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Actions for " + pythonId })).toBeNull()
  await user.click(screen.getByRole("button", { name: "Actions for Website" }))
  await user.click(await screen.findByRole("menuitem", { name: "Restore" }))
  const dialog = within(await screen.findByRole("dialog", { name: "Restore project" }))
  expect(mock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0)
  await user.click(dialog.getByRole("button", { name: "Restore" }))
  await waitFor(() => expect(screen.queryByText("Website")).toBeNull())
  expect(screen.getByText("Node fixture")).toBeTruthy()
  expect(mock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1)
})

it("requires named confirmation and verifies absence after archived deletion", async () => {
  const mock = setup()
  const user = userEvent.setup()
  render(<ArchivedProjects refreshVersion={0} />)
  await user.click(await screen.findByRole("button", { name: "Actions for Node fixture" }))
  await user.click(await screen.findByRole("menuitem", { name: "Delete permanently" }))
  const dialog = within(await screen.findByRole("dialog", { name: "Delete project permanently" }))
  const button = dialog.getByRole("button", { name: "Delete permanently" }) as HTMLButtonElement
  expect(button.disabled).toBe(true)
  await user.type(dialog.getByRole("textbox"), node.name)
  await user.click(button)
  await waitFor(() => expect(screen.queryByText("Node fixture")).toBeNull())
  expect(mock.mock.calls.filter(([, init]) => init?.method === "DELETE")).toHaveLength(1)
  expect(screen.getByText("Website")).toBeTruthy()
})

it("cancels a pending confirmation on page refresh", async () => {
  const mock = setup()
  const user = userEvent.setup()
  const view = render(<ArchivedProjects refreshVersion={0} />)
  await user.click(await screen.findByRole("button", { name: "Actions for Website" }))
  await user.click(await screen.findByRole("menuitem", { name: "Restore" }))
  await screen.findByRole("dialog")
  await act(async () => { view.rerender(<ArchivedProjects refreshVersion={1} />) })
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(mock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0)
})


it("omits empty archive table headers", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ archives: [] }) })))
  render(<ArchivedProjects refreshVersion={0} />)
  await screen.findByText("No archived projects")
  expect(screen.queryByRole("table", { name: "Archived projects" })).toBeNull()
})

it("captures a retained project without restoring it and verifies its independent inventory", async () => {
  const mock = setup()
  const user = userEvent.setup()
  const busy = vi.fn()
  render(<ArchivedProjects refreshVersion={0} onBusy={busy} />)
  await user.click(await screen.findByRole("button", { name: "Actions for Node fixture" }))
  await user.click(await screen.findByRole("menuitem", { name: "Create backup" }))
  await waitFor(() => expect(busy.mock.calls).toEqual([[true], [false]]))
  const url = "/api/v1/node-projects/" + nodeId + "/project-backups"
  expect(mock.mock.calls.filter(([, init]) => init?.method === "POST").map(([input]) => String(input))).toEqual([url])
  expect(mock.mock.calls.filter(([input]) => String(input) === url)).toHaveLength(2)
  expect(screen.getByText("Node fixture")).toBeTruthy()
  expect(screen.getByText("Website")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Actions for " + pythonId })).toBeNull()
})

it.each(["static", "node", "python"] as const)("restores and permanently deletes the exact %s archive", async kind => {
  const target = kind === "static" ? { id: staticId, name: site.name } :
    kind === "node" ? { id: nodeId, name: node.name } : { id: pythonId, name: "Python fixture" }
  const root = kind === "static" ? "/api/v1/sites" : "/api/v1/" + kind + "-projects"
  const row = kind === "static" ? site : { ...target, kind, createdAt, layout: "draft", state: "retained" }
  const route = root + "/" + target.id
  let archived = true
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const send = (data: unknown) => ({ ok: true, json: async () => data })
    if (url.endsWith("/archived")) return send({ archives: url === root + "/archived" && archived ? [row] : [] })
    if (url === route + "/archive-revision") return send({ ...target, revision })
    if (url === route + "/restore-archive" && init?.method === "POST") {
      expect(JSON.parse(String(init.body))).toEqual({ approved: true, expectedRevision: revision })
      archived = false
      return send(kind === "static" ? { site: { ...target, state: "stopped", pid: null } } :
        { restored: target.id, state: "not-provisioned" })
    }
    if (url === root) return send(kind === "static" ? { sites: [target] } : { projects: [target] })
    if (url === route + "/deletion-review") return send({ ...target, kind, revision, layout: kind === "static" ? "provisioned" : "draft",
      scopes: [{ scope: "archive", entries: 1, bytes: 42 }], entries: 1, bytes: 42, state: "reviewed-retained" })
    if (url === route + "/delete-archive" && init?.method === "DELETE") {
      expect(JSON.parse(String(init.body))).toEqual({ approved: true, name: target.name, expectedRevision: revision })
      archived = false
      return send({ deleted: target.id, revision })
    }
    throw new Error("Unexpected request " + url)
  })
  vi.stubGlobal("fetch", fetcher)
  const user = userEvent.setup()
  const view = render(<ArchivedProjects refreshVersion={0} />)
  await user.click(await screen.findByRole("button", { name: "Actions for " + target.name }))
  await user.click(await screen.findByRole("menuitem", { name: "Restore" }))
  await user.click(within(await screen.findByRole("dialog", { name: "Restore project" })).getByRole("button", { name: "Restore" }))
  await screen.findByText("No archived projects")
  // The actual archive action is independently covered in each hosting settings suite.
  archived = true
  view.rerender(<ArchivedProjects refreshVersion={1} />)
  await user.click(await screen.findByRole("button", { name: "Actions for " + target.name }))
  await user.click(await screen.findByRole("menuitem", { name: "Delete permanently" }))
  const dialog = within(await screen.findByRole("dialog", { name: "Delete project permanently" }))
  const button = dialog.getByRole("button", { name: "Delete permanently" }) as HTMLButtonElement
  expect(button.disabled).toBe(true)
  await user.type(dialog.getByRole("textbox"), target.name)
  await user.click(button)
  await screen.findByText("No archived projects")
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === "DELETE").map(([url]) => String(url))).toEqual([route + "/delete-archive"])
})

it.each([staticId, nodeId, pythonId])("surfaces the linked archive first without changing any project", async id => {
  const mock = setup()
  render(<ArchivedProjects refreshVersion={0} linkedProjectId={id} />)
  const badge = await screen.findByText("Linked project")
  const table = screen.getByRole("table", { name: "Archived projects" })
  const rows = within(table).getAllByRole("row")
  expect(rows).toHaveLength(4)
  expect(rows[1]).toBe(badge.closest("tr"))
  expect(mock.mock.calls.every(([, options]) => !options?.method || options.method === "GET")).toBe(true)
})

it("keeps all archives visible when a specific project is absent", async () => {
  setup()
  render(<ArchivedProjects refreshVersion={0} linkedProjectId={"node-" + "0".repeat(32)} />)
  await screen.findByText("The linked project is not in Archives.")
  expect(screen.getByText("Website")).toBeTruthy()
  expect(screen.getByText("Node fixture")).toBeTruthy()
  expect(screen.queryByText("Linked project")).toBeNull()
})

it("does not claim absence if the linked inventory failed", async () => {
  setup()
  const original = globalThis.fetch
  vi.stubGlobal("fetch", (input: RequestInfo | URL, options?: RequestInit) =>
    String(input) === "/api/v1/node-projects/archived" ? Promise.reject(new Error("Unavailable")) : original(input, options))
  render(<ArchivedProjects refreshVersion={0} linkedProjectId={nodeId} />)
  await screen.findByText("Node archive inventory unavailable.")
  expect(screen.queryByText("The linked project is not in Archives.")).toBeNull()
  expect(screen.getByText("Website")).toBeTruthy()
})

it("finds archived projects by name and type without sending new requests", async () => {
  const mock = setup()
  const user = userEvent.setup()
  render(<ArchivedProjects refreshVersion={0} />)
  await screen.findByText("Website")
  const field = screen.getByRole("searchbox", { name: "Find archived project" })
  const before = mock.mock.calls.length
  await user.type(field, "  NODE   Fixture  ")
  expect(screen.getByText("Node fixture")).toBeTruthy()
  expect(screen.queryByText("Website")).toBeNull()
  expect(screen.getByText("1 of 3 archived projects")).toBeTruthy()
  await user.clear(field)
  await user.type(field, "no matching archive")
  expect(screen.getByText("No archived projects match your search")).toBeTruthy()
  expect(screen.queryByRole("table", { name: "Archived projects" })).toBeNull()
  await user.clear(field)
  expect(screen.getByText("Website")).toBeTruthy()
  expect(mock.mock.calls).toHaveLength(before)
})

it("describes empty search results as partial if any archive inventory failed", async () => {
  setup()
  const original = globalThis.fetch
  vi.stubGlobal("fetch", (input: RequestInfo | URL, options?: RequestInit) =>
    String(input) === "/api/v1/node-projects/archived" ? Promise.reject(new Error("Unavailable")) : original(input, options))
  render(<ArchivedProjects refreshVersion={0} />)
  await screen.findByText("Node archive inventory unavailable.")
  await userEvent.setup().type(screen.getByRole("searchbox", { name: "Find archived project" }), "Node fixture")
  expect(screen.getByText("No matches in the archives that could be loaded")).toBeTruthy()
  expect(screen.getByText("Node archive inventory unavailable.")).toBeTruthy()
})

it("does not keep a restored-project link when its selected archive changes during readback", async () => {
  const request = "/api/v1/sites/" + staticId + "/restore-archive"
  const root = "/api/v1/sites"
  let archived = true
  let finishActive: (response: unknown) => void = () => {}
  const activeReply = new Promise(resolve => { finishActive = resolve })
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const send = (data: unknown) => ({ ok: true, json: async () => data })
    if (url === root + "/archived") return send({ archives: archived ? [site] : [] })
    if (url.endsWith("/archived")) return send({ archives: [] })
    if (url === request && init?.method === "POST") {
      archived = false
      throw new Error("Response lost")
    }
    if (url === root) return activeReply
    throw new Error("Unexpected request " + url)
  })
  vi.stubGlobal("fetch", fetcher)
  const user = userEvent.setup()
  const view = render(<ArchivedProjects linkedProjectId={staticId} refreshVersion={0} />)
  await user.click(await screen.findByRole("button", { name: "Actions for Website" }))
  await user.click(await screen.findByRole("menuitem", { name: "Restore" }))
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Restore" }))
  await screen.findByText(/Restore could not be confirmed/)
  view.rerender(<ArchivedProjects linkedProjectId={staticId} refreshVersion={1} />)
  await waitFor(() => expect(fetcher.mock.calls.filter(([url]) => url === root)).toHaveLength(1))
  view.rerender(<ArchivedProjects linkedProjectId={nodeId} refreshVersion={1} />)
  await act(async () => { finishActive({ ok: true, json: async () => ({ sites: [site] }) }) })
  expect(screen.queryByRole("link", { name: "Open project" })).toBeNull()
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1)
})
