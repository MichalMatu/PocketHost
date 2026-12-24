import { afterEach, expect, it, vi } from "vitest"
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ProjectBackupsPanel } from "../src/app/hosting/project-backups-panel"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const id = "node-" + "a".repeat(32)
const snapshot = "b".repeat(64)
const row = { projectId: id, snapshot, time: "2026-12-16T00:00:00Z", scope: "full-project", logicalBytes: 42 }
const target = { kind: "node" as const, id, captureAllowed: true }
const url = "/api/v1/node-projects/" + id + "/project-backups"
const send = (data: unknown) => ({ ok: true, json: async () => data })

it("creates a scoped project backup and reads back the new snapshot", async () => {
  let rows: typeof row[] = []
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    expect(String(input)).toBe(url)
    if (init?.method === "POST") {
      expect(JSON.parse(String(init.body))).toEqual({ approved: true, archived: false })
      rows = [row]
      return send({ projectId: id, snapshot, scope: "full-project", bytes: 42 })
    }
    return send({ snapshots: rows, enabled: true })
  })
  vi.stubGlobal("fetch", mock)
  render(<ProjectBackupsPanel target={target} refreshVersion={0} />)
  await screen.findByText("No project backups")
  await userEvent.setup().click(screen.getByRole("button", { name: "Create backup" }))
  await screen.findByText(snapshot.slice(0, 12))
  expect(screen.getByRole("columnheader", { name: "Logical size" })).toBeTruthy()
  expect(screen.getByText("42 B")).toBeTruthy()
  expect(mock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1)
})

it("shows independent central snapshots and stages the exact project without capture", async () => {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const route = String(input)
    if (route === url + "/" + snapshot + "/stage") {
      expect(JSON.parse(String(init?.body))).toEqual({ approved: true })
      return send({ projectId: id, snapshot, stagingId: "restore-12345678-1234-1234-1234-123456789abc", verified: true, restoredLive: false })
    }
    return send({ snapshots: route === "/api/v1/node-projects/project-backups" ? [row] : [], enabled: true })
  })
  vi.stubGlobal("fetch", mock)
  render(<ProjectBackupsPanel refreshVersion={0} />)
  await screen.findByText(id)
  expect(screen.queryByRole("button", { name: "Create backup" })).toBeNull()
  await userEvent.setup().click(screen.getByRole("button", { name: "Restore snapshot " + snapshot.slice(0, 12) + " to staging" }))
  await waitFor(() => expect(mock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1))
})

it("disables capture for a running or otherwise unavailable project", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => send({ snapshots: [], enabled: true })))
  render(<ProjectBackupsPanel target={{ ...target, captureAllowed: false }} refreshVersion={0} />)
  await screen.findByText("No project backups")
  expect((screen.getByRole("button", { name: "Create backup" }) as HTMLButtonElement).disabled).toBe(true)
})

it("keeps an unknown snapshot size distinct from a zero-byte snapshot without extra reads", async () => {
  const { logicalBytes: _size, ...unknown } = row
  void _size
  const mock = vi.fn(async () => send({ snapshots: [unknown, { ...row, snapshot: "c".repeat(64), logicalBytes: 0 }], enabled: true }))
  vi.stubGlobal("fetch", mock)
  render(<ProjectBackupsPanel target={target} refreshVersion={0} />)
  await screen.findByText(snapshot.slice(0, 12))
  expect(screen.getByText("—")).toBeTruthy()
  expect(screen.getByText("0 B")).toBeTruthy()
  expect(mock).toHaveBeenCalledTimes(1)
})

it.each([
  ["static", "site", "/api/v1/sites", "Does not include activity logs."],
  ["node", "node", "/api/v1/node-projects", "Does not include installed dependencies or generated builds."],
  ["python", "python", "/api/v1/python-projects", "database consistency is not checked."],
] as const)("explains backup scope and shows a verified staging receipt for %s", async (kind, prefix, root, scope) => {
  const projectId = prefix + "-" + "8".repeat(32)
  const backupUrl = root + "/" + projectId + "/project-backups"
  const stagingId = "restore-12345678-1234-1234-1234-123456789abc"
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const route = String(input)
    if (init?.method === "POST") {
      expect(route).toBe(backupUrl + "/" + snapshot + "/stage")
      expect(JSON.parse(String(init.body))).toEqual({ approved: true })
      return send({ projectId, snapshot, stagingId, verified: true, restoredLive: false })
    }
    expect(route).toBe(backupUrl)
    return send({ enabled: true, snapshots: [{ ...row, projectId }] })
  })
  vi.stubGlobal("fetch", mock)
  render(<ProjectBackupsPanel target={{ kind, id: projectId, captureAllowed: false }} refreshVersion={0} />)
  const restore = await screen.findByRole("button", { name: /Restore snapshot .* to staging/ })
  const create = screen.getByRole("button", { name: "Create backup" })
  expect(document.getElementById(create.getAttribute("aria-describedby")!)?.textContent).toContain(scope)
  expect(document.getElementById(restore.getAttribute("aria-describedby")!)?.textContent)
    .toContain("It does not replace live data or start the project.")
  expect(screen.queryByRole("status", { name: "Verified restore copy" })).toBeNull()
  expect(mock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0)
  await userEvent.setup().click(restore)
  const status = await screen.findByRole("status", { name: "Verified restore copy" })
  expect(within(status).getByText("Restore copy verified in staging. Live data unchanged.")).toBeTruthy()
  expect(within(status).getByText(stagingId)).toBeTruthy()
  expect(status.textContent).toContain(projectId)
  expect(status.textContent).toContain(snapshot.slice(0, 12))
  expect(mock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1)
})

it.each([["static", "site", "/api/v1/sites"], ["node", "node", "/api/v1/node-projects"],
  ["python", "python", "/api/v1/python-projects"]] as const)("keeps only the unconfirmed %s restore paused after Refresh", async (kind, prefix, root) => {
  const projectId = prefix + "-" + "8".repeat(32)
  const backupUrl = root + "/" + projectId + "/project-backups"
  const other = "c".repeat(64)
  let inventoryFails = false
  let confirmed = false
  const stagingId = "restore-12345678-1234-1234-1234-123456789abc"
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const route = String(input)
    if (init?.method === "POST") {
      if (route.endsWith(snapshot + "/stage")) throw new Error("Response lost")
      return send({ projectId, snapshot: other, stagingId: "restore-12345678-1234-1234-1234-123456789abc", verified: true, restoredLive: false })
    }
    if (route === backupUrl + "/" + snapshot + "/stage")
      return send(confirmed ? { state: "verified", projectId, snapshot, stagingId } : { state: "unconfirmed", projectId, snapshot })
    expect(route).toBe(backupUrl)
    if (inventoryFails) throw new Error("Read unavailable")
    return send({ enabled: true, snapshots: [{ ...row, projectId }, { ...row, projectId, snapshot: other }] })
  })
  vi.stubGlobal("fetch", mock)
  const target = { kind, id: projectId, captureAllowed: false }
  const name = "Restore snapshot " + snapshot.slice(0, 12) + " to staging"
  const view = render(<ProjectBackupsPanel target={target} refreshVersion={0} />)
  const user = userEvent.setup()
  await user.click(await screen.findByRole("button", { name }))
  await screen.findByRole("alert", { name: "" })
  inventoryFails = true
  view.rerender(<ProjectBackupsPanel target={target} refreshVersion={1} />)
  await screen.findByText(/backup inventory unavailable/)
  expect(screen.getByText(/Check staging to read the receipt/)).toBeTruthy()
  inventoryFails = false
  view.rerender(<ProjectBackupsPanel target={target} refreshVersion={2} />)
  const check = await screen.findByRole("button", { name: "Check staging for " + snapshot.slice(0, 12) })
  expect(screen.queryByRole("button", { name })).toBeNull()
  await user.click(check)
  await screen.findByText("No verified staging receipt. Restore remains paused.")
  expect(screen.queryByRole("status", { name: "Verified restore copy" })).toBeNull()
  expect(mock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1)
  await user.click(screen.getByRole("button", { name: "Restore snapshot " + other.slice(0, 12) + " to staging" }))
  expect(await screen.findByRole("status", { name: "Verified restore copy" })).toBeTruthy()
  expect(screen.queryByRole("button", { name })).toBeNull()
  confirmed = true
  await user.click(screen.getByRole("button", { name: "Check staging for " + snapshot.slice(0, 12) }))
  await waitFor(() => expect(screen.getByRole("status", { name: "Verified restore copy" }).textContent).toContain(snapshot.slice(0, 12)))
  expect(mock.mock.calls.filter(([, init]) => init?.method === "POST").map(([input]) => String(input))).toEqual([
    backupUrl + "/" + snapshot + "/stage", backupUrl + "/" + other + "/stage",
  ])
})

it("keeps a pending restore disabled across an inventory refresh and displays its exact receipt", async () => {
  const stagingId = "restore-12345678-1234-1234-1234-123456789abc"
  let complete: (result: ReturnType<typeof send>) => void = () => {}
  const response = new Promise<ReturnType<typeof send>>(resolve => { complete = resolve })
  const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    void _input
    return init?.method === "POST" ? response : send({ enabled: true, snapshots: [row] })
  })
  vi.stubGlobal("fetch", fetcher)
  const view = render(<ProjectBackupsPanel target={target} refreshVersion={0} />)
  const name = "Restore snapshot " + snapshot.slice(0, 12) + " to staging"
  await userEvent.setup().click(await screen.findByRole("button", { name }))
  view.rerender(<ProjectBackupsPanel target={target} refreshVersion={1} />)
  expect((await screen.findByRole("button", { name }) as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByText("Waiting for restore confirmation…")).toBeTruthy()
  await act(async () => { complete(send({ projectId: id, snapshot, stagingId, verified: true, restoredLive: false })) })
  expect(within(await screen.findByRole("status", { name: "Verified restore copy" })).getByText(stagingId)).toBeTruthy()
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1)
})

it("does not re-enable a second backup after the first response is lost, even after reopening", async () => {
  const reopened = { ...target, id: "node-" + "7".repeat(32) }
  const route = "/api/v1/node-projects/" + reopened.id + "/project-backups"
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    expect(String(input)).toBe(route)
    if (init?.method === "POST") throw new Error("Response lost")
    return send({ snapshots: [], enabled: true })
  })
  vi.stubGlobal("fetch", mock)
  const user = userEvent.setup()
  const view = render(<ProjectBackupsPanel target={reopened} refreshVersion={0} />)
  await screen.findByText("No project backups")
  await user.click(screen.getByRole("button", { name: "Create backup" }))
  await screen.findByRole("alert")
  view.unmount()
  render(<ProjectBackupsPanel target={reopened} refreshVersion={1} />)
  await screen.findByText("No project backups")
  expect((screen.getByRole("button", { name: "Create backup" }) as HTMLButtonElement).disabled).toBe(true)
  expect(screen.queryByRole("button", { name: "Allow a new backup" })).toBeNull()
  await user.click(screen.getByRole("button", { name: "Check saved backups" }))
  expect(mock.mock.calls.filter(([, opt]) => opt?.method === "POST")).toHaveLength(1)
  await user.click(await screen.findByRole("button", { name: "Allow a new backup" }))
  expect((screen.getByRole("button", { name: "Create backup" }) as HTMLButtonElement).disabled).toBe(false)
  expect(mock.mock.calls.filter(([, opt]) => opt?.method === "POST")).toHaveLength(1)
})

it.each([["static", "site", "/api/v1/sites"], ["node", "node", "/api/v1/node-projects"],
  ["python", "python", "/api/v1/python-projects"]] as const)("shows incomplete %s backups without a restore action", async (kind, prefix, root) => {
  const projectId = prefix + "-" + "9".repeat(32)
  const incomplete = "d".repeat(64)
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    expect(String(input)).toBe(root + "/" + projectId + "/project-backups")
    expect(init?.method).not.toBe("POST")
    return send({ enabled: true, snapshots: [{ ...row, projectId }, { ...row, projectId, snapshot: incomplete, quality: "incomplete" }] })
  })
  vi.stubGlobal("fetch", mock)
  render(<ProjectBackupsPanel target={{ kind, id: projectId, captureAllowed: false }} refreshVersion={0} />)
  const rows = await screen.findAllByRole("row")
  const partial = rows.find(row => row.textContent?.includes(incomplete.slice(0, 12)))!
  expect(within(partial).getByText("Incomplete backup")).toBeTruthy()
  expect(within(partial).queryByRole("button")).toBeNull()
  expect((screen.getByRole("button", { name: "Restore snapshot " + snapshot.slice(0, 12) + " to staging" }) as HTMLButtonElement).disabled).toBe(false)
})
