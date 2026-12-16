import { afterEach, expect, it, vi } from "vitest"
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ArchivedProjects } from "../src/app/hosting/archived-projects"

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
