import { afterEach, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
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
