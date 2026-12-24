import { afterEach, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { ProjectBackupInventoryPressure, readProjectBackups } from "../src/app/hosting/project-backup-client"
import { ProjectBackupsPanel } from "../src/app/hosting/project-backups-panel"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const id = "node-" + "a".repeat(32)
const snapshot = "b".repeat(64)
const url = "/api/v1/node-projects/project-backups"
const scopedUrl = "/api/v1/node-projects/" + id + "/project-backups"
const row = { projectId: id, snapshot, time: "2026-12-16T00:00:00Z", scope: "full-project" }
const pressure = () => ({ ok: false, status: 409, json: async () => ({ error: "project-backup-inventory-pressure" }) })

it("distinguishes only the exact overview pressure receipt from other failures", async () => {
  const mock = vi.fn(async () => pressure())
  vi.stubGlobal("fetch", mock)
  await expect(readProjectBackups("node", "")).rejects.toBeInstanceOf(ProjectBackupInventoryPressure)
  await expect(readProjectBackups("node", "", id)).rejects.toThrow("unavailable or unconfirmed")
  expect(mock.mock.calls).toHaveLength(2)
})

it("shows pressure without inventing inventory and permits a scoped saved-backup read", async () => {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    expect(init?.method).not.toBe("POST")
    if (String(input) === url) return pressure()
    return { ok: true, status: 200, json: async () => ({ snapshots: String(input) === scopedUrl ? [row] : [], enabled: true }) }
  })
  vi.stubGlobal("fetch", mock)
  const view = render(<ProjectBackupsPanel refreshVersion={0} />)
  await screen.findByText(/Node backup inventory exceeds the overview limit/)
  expect(screen.queryByText("No project backups")).toBeNull()
  expect(screen.queryByRole("table", { name: "Project backups" })).toBeNull()
  view.rerender(<ProjectBackupsPanel target={{ kind: "node", id, captureAllowed: true }} refreshVersion={0} />)
  await screen.findByText(snapshot.slice(0, 12))
  expect(screen.queryByText(/inventory exceeds the overview limit/)).toBeNull()
  expect(mock.mock.calls.filter(([input]) => String(input) === scopedUrl)).toHaveLength(1)
})
