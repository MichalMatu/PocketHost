import { afterEach, expect, it, vi } from "vitest"
import { captureProjectBackup, readProjectBackups, stageProjectBackup } from "../src/app/hosting/project-backup-client"

afterEach(() => vi.unstubAllGlobals())
const id = "node-" + "a".repeat(32)
const other = "node-" + "b".repeat(32)
const snapshot = "c".repeat(64)
const row = { projectId: id, snapshot, time: "2026-12-16T00:00:00Z", scope: "full-project" as const }
const target = { kind: "node" as const, id }
const url = "/api/v1/node-projects/" + id + "/project-backups"
const send = (data: unknown) => ({ ok: true, json: async () => data })

it("reads independent inventory and rejects a different project in scoped inventory", async () => {
  const mock = vi.fn(async () => send({ enabled: true, snapshots: [{ ...row, projectId: other }] }))
  vi.stubGlobal("fetch", mock)
  await expect(readProjectBackups("node", "")).resolves.toMatchObject({ enabled: true })
  await expect(readProjectBackups("node", "", id)).rejects.toThrow("identity changed")
  expect(mock.mock.calls).toHaveLength(2)
})

it("uses the existing runtime routes and confirms capture by inventory", async () => {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    expect(String(input)).toBe(url)
    if (init?.method === "POST") {
      expect(init.headers).toMatchObject({ "X-PocketHost-Intent": "owned-node-project", "X-PocketHost-Node-Owner": "token" })
      expect(JSON.parse(String(init.body))).toEqual({ approved: true, archived: true })
      return send({ snapshot, projectId: id, scope: "full-project", bytes: 42 })
    }
    return send({ enabled: true, snapshots: [row] })
  })
  vi.stubGlobal("fetch", mock)
  await expect(captureProjectBackup(target, true, "token")).resolves.toEqual({ enabled: true, snapshots: [row] })
  expect(mock).toHaveBeenCalledTimes(2)
})

it("requires the matching verified staging receipt, never live restore", async () => {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    expect(String(input)).toBe(url + "/" + snapshot + "/stage")
    expect(JSON.parse(String(init?.body))).toEqual({ approved: true })
    return send({ projectId: id, snapshot, stagingId: "restore-12345678-1234-1234-1234-123456789abc", verified: true, restoredLive: false })
  })
  vi.stubGlobal("fetch", mock)
  await expect(stageProjectBackup(target, { ...row, projectId: other }, "")).rejects.toThrow("another project")
  expect(mock).not.toHaveBeenCalled()
  await expect(stageProjectBackup(target, row, "")).resolves.toMatchObject({ verified: true, restoredLive: false })
  mock.mockResolvedValueOnce(send({ projectId: id, snapshot, stagingId: "restore-12345678-1234-1234-1234-123456789abc", verified: true, restoredLive: true }))
  await expect(stageProjectBackup(target, row, "")).rejects.toThrow()
})
