import * as React from "react"
import { expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { NodeDataPanel } from "@/app/projects/node-data-panel"

const PROJECT = "node-" + "a".repeat(32)
const OTHER = "node-" + "b".repeat(32)
const SNAPSHOT = "snapshot-" + "c".repeat(32)
const index = {
  verification: "metadata-only",
  snapshotCreationEnabled: false,
  snapshots: [{
    snapshot: SNAPSHOT,
    createdAt: "2026-11-22T00:00:00.000Z",
    schema: 2,
    files: 1,
    bytes: 8,
    directories: 1,
    integrity: "not-checked",
  }],
}
const scope = {
  data: {
    projectId: PROJECT,
    state: "not-configured",
    fileCount: 0,
    totalBytes: 0,
    categories: {
      uploads: { fileCount: 0, totalBytes: 0, directoryCount: 0 },
      db: { fileCount: 0, totalBytes: 0, directoryCount: 0 },
      state: { fileCount: 0, totalBytes: 0, directoryCount: 0 },
    },
    backupReady: false,
    consistency: "offline-required",
  },
  recovery: {
    status: "data-not-configured",
    runtimeState: "not-provisioned",
    snapshotEnabled: false,
    requirements: {
      dataOwned: false,
      runtimeStopped: false,
      databaseConsistent: false,
      snapshotApproved: false,
    },
  },
}

function display(getJson: (url: string) => Promise<Record<string, unknown>>) {
  const action = (fn: () => Promise<void>) => { void fn().catch(() => undefined) }
  const view = render(<NodeDataPanel projectId={PROJECT} ownerAuthorized
    busy={false} getJson={getJson} action={action} />)
  fireEvent.click(screen.getByText("Application data", { exact: false }))
  fireEvent.click(screen.getByRole("button", { name: "Inspect data storage" }))
  return { view, action }
}

it("retains detached snapshots when damaged live data inspection fails", async () => {
  const requests = vi.fn(async (url: string) => {
    if (url.endsWith("/data-scope")) throw new Error("damaged source")
    if (url.endsWith("/data-snapshots")) return index
    if (url.endsWith("/verify")) return { verification: {
      snapshot: SNAPSHOT, integrity: "verified", files: 1, bytes: 8, directories: 1,
    } }
    throw new Error("Unexpected request " + url)
  })
  display(requests)
  await screen.findByText("Detached local snapshots (1)")
  expect(screen.getByText(/Current application data could not be inspected/)).toBeTruthy()
  expect(screen.getByText(SNAPSHOT)).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "Verify stored bytes" }))
  await screen.findByText(/Archive matches its manifest/)
  expect(requests.mock.calls.some(([url]) => url.endsWith("/" + SNAPSHOT + "/verify"))).toBe(true)
})

it.each([
  ["wrong byte count", { bytes: 7 }],
  ["wrong file count", { files: 2 }],
  ["wrong directory count", { directories: 2 }],
  ["different snapshot identity", { snapshot: "snapshot-" + "d".repeat(32) }],
])("does not claim verified integrity on %s", async (_reason, mismatch) => {
  const requests = vi.fn(async (url: string) => {
    if (url.endsWith("/data-scope")) throw new Error("source unavailable")
    if (url.endsWith("/data-snapshots")) return index
    if (url.endsWith("/verify")) return { verification: {
      snapshot: SNAPSHOT, integrity: "verified", files: 1, bytes: 8, directories: 1,
      ...mismatch,
    } }
    throw new Error("Unexpected request " + url)
  })
  display(requests)
  await screen.findByText("Detached local snapshots (1)")
  fireEvent.click(screen.getByRole("button", { name: "Verify stored bytes" }))
  await screen.findByText(/Integrity could not be confirmed/)
  expect(screen.queryByText(/Archive matches its manifest/)).toBeNull()
})

it("retains current-data information when detached snapshot listing fails", async () => {
  const requests = vi.fn(async (url: string) => {
    if (url.endsWith("/data-scope")) return scope
    if (url.endsWith("/data-snapshots")) throw new Error("archive inaccessible")
    throw new Error("Unexpected request " + url)
  })
  display(requests)
  await screen.findByText("Storage: not configured.")
  expect(screen.getByText(/Detached snapshots could not be listed/)).toBeTruthy()
  expect(screen.queryByText(/No snapshots recorded for this project/)).toBeNull()
  expect(screen.queryByRole("button", { name: "Verify stored bytes" })).toBeNull()
})

it("discards snapshot metadata when owner session or selected project changes", async () => {
  const requests = vi.fn(async (url: string) =>
    url.endsWith("/data-scope") ? scope : index)
  const { view, action } = display(requests)
  await screen.findByText("Detached local snapshots (1)")
  view.rerender(<NodeDataPanel projectId={OTHER} ownerAuthorized={false}
    busy={false} getJson={requests} action={action} />)
  expect(screen.queryByText(SNAPSHOT)).toBeNull()
  expect((screen.getByRole("button", { name: "Inspect data storage" }) as HTMLButtonElement).disabled)
    .toBe(true)
})


it("does not let an older inspection overwrite newer detached snapshot results", async () => {
  let completeFirstIndex: ((value: Record<string, unknown>) => void) | undefined
  let indexRequests = 0
  const requests = vi.fn(async (url: string) => {
    if (url.endsWith("/data-scope")) return scope
    if (url.endsWith("/data-snapshots")) {
      indexRequests += 1
      if (indexRequests === 1) {
        return new Promise<Record<string, unknown>>((resolve) => {
          completeFirstIndex = resolve
        })
      }
      return { ...index, snapshots: [] }
    }
    throw new Error("Unexpected request " + url)
  })
  display(requests)
  fireEvent.click(screen.getByRole("button", { name: "Inspect data storage" }))
  await screen.findByText("Detached local snapshots (0)")
  await act(async () => {
    completeFirstIndex!(index)
  })
  expect(screen.queryByText("Detached local snapshots (1)")).toBeNull()
  expect(screen.queryByText(SNAPSHOT)).toBeNull()
  expect(screen.getByText(/No snapshots recorded for this project/)).toBeTruthy()
})

it("does not reuse an in-flight verification after a new inspection", async () => {
  let completeVerification: ((value: Record<string, unknown>) => void) | undefined
  const requests = vi.fn(async (url: string) => {
    if (url.endsWith("/data-scope")) return scope
    if (url.endsWith("/data-snapshots")) return index
    if (url.endsWith("/verify")) {
      return new Promise<Record<string, unknown>>((resolve) => {
        completeVerification = resolve
      })
    }
    throw new Error("Unexpected request " + url)
  })
  display(requests)
  await screen.findByText("Detached local snapshots (1)")
  fireEvent.click(screen.getByRole("button", { name: "Verify stored bytes" }))
  await screen.findByText(/Checking stored bytes/)
  fireEvent.click(screen.getByRole("button", { name: "Inspect data storage" }))
  await screen.findByText("Detached local snapshots (1)")
  await act(async () => {
    completeVerification!({ verification: {
      snapshot: SNAPSHOT, integrity: "verified", files: 1, bytes: 8, directories: 1,
    } })
  })
  expect(screen.queryByText(/Archive matches its manifest/)).toBeNull()
  expect(screen.queryByText(/Checking stored bytes/)).toBeNull()
})

it("offers staging restore only when the server enables it and the owner confirms", async () => {
  const post = vi.fn<(url: string, method: string, body: unknown) => Promise<{ restoredToStaging: boolean; projectId: string; snapshot: string; files: number; stagingId: string }>>(async () => ({
    restoredToStaging: true, projectId: PROJECT, snapshot: SNAPSHOT, files: 1,
    stagingId: "restore-" + "d".repeat(32),
  }))
  const message = vi.fn()
  const requests = vi.fn(async (url: string, method?: "POST", body?: unknown) => {
    if (method === "POST") return post(url, method, body)
    return url.endsWith("/data-scope") ? scope : { ...index, snapshotRestoreEnabled: true }
  })
  const action = (fn: () => Promise<void>) => { void fn().catch(() => undefined) }
  render(<NodeDataPanel standalone projectId={PROJECT} ownerAuthorized busy={false}
    getJson={requests} action={action} onMessage={message} />)
  fireEvent.click(screen.getByRole("button", { name: "Inspect data storage" }))
  const restore = await screen.findByRole("button", { name: "Restore to staging" })
  fireEvent.click(restore)
  const dialog = await screen.findByRole("dialog")
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
  expect(post).not.toHaveBeenCalled()
  fireEvent.click(restore)
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Restore to staging" }))
  await act(async () => {})
  expect(post.mock.calls).toEqual([["/api/v1/node-projects/" + PROJECT +
    "/data-snapshots/" + SNAPSHOT + "/restore", "POST", { approved: true }]])
  expect(message).toHaveBeenCalledWith(expect.stringContaining("No live files replaced."))
})

it("does not offer restore against an older or disabled API", async () => {
  display(async url => url.endsWith("/data-scope") ? scope : index)
  await screen.findByText("Detached local snapshots (1)")
  expect(screen.queryByRole("button", { name: "Restore to staging" })).toBeNull()
})

it("cancels a staging restore decision when project or owner scope changes", async () => {
  const post = vi.fn()
  const requests = vi.fn(async (url: string, method?: "POST") => {
    if (method === "POST") return post()
    return url.endsWith("/data-scope") ? scope : { ...index, snapshotRestoreEnabled: true }
  })
  const action = (fn: () => Promise<void>) => { void fn().catch(() => undefined) }
  const view = render(<NodeDataPanel standalone projectId={PROJECT} ownerAuthorized busy={false}
    getJson={requests} action={action} />)
  fireEvent.click(screen.getByRole("button", { name: "Inspect data storage" }))
  fireEvent.click(await screen.findByRole("button", { name: "Restore to staging" }))
  await screen.findByRole("dialog")
  await act(async () => { view.rerender(<NodeDataPanel standalone projectId={OTHER}
    ownerAuthorized={false} busy={false} getJson={requests} action={action} />) })
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(post).not.toHaveBeenCalled()
})

it("creates a checked snapshot only after stopped review and explicit confirmation", async () => {
  const ready = {
    data: { ...scope.data, state: "owned-private", fileCount: 1, totalBytes: 8,
      categories: { ...scope.data.categories, uploads: { fileCount: 1, totalBytes: 8, directoryCount: 1 } } },
    recovery: { ...scope.recovery, status: "manual-review-required", runtimeState: "stopped",
      requirements: { ...scope.recovery.requirements, dataOwned: true, runtimeStopped: true } },
  }
  const enabled = { ...index, snapshotCreationEnabled: true, snapshotRestoreEnabled: true }
  const post = vi.fn<(url: string, method: string, body: unknown) => Promise<{ snapshotCreated: boolean; projectId: string; snapshot: string; files: number; bytes: number }>>(async () => ({
    snapshotCreated: true, projectId: PROJECT, snapshot: SNAPSHOT, files: 1, bytes: 8,
  }))
  const message = vi.fn()
  const requests = vi.fn(async (url: string, method?: "POST", body?: unknown) => {
    if (method === "POST") return post(url, method, body)
    if (url.endsWith("/data-scope")) return ready
    return { ...enabled, snapshots: post.mock.calls.length ? index.snapshots : [] }
  })
  const action = (fn: () => Promise<void>) => { void fn().catch(() => undefined) }
  render(<NodeDataPanel standalone projectId={PROJECT} ownerAuthorized busy={false}
    getJson={requests} action={action} onMessage={message} />)
  fireEvent.click(screen.getByRole("button", { name: "Inspect data storage" }))
  const create = await screen.findByRole("button", { name: "Create snapshot" })
  fireEvent.click(create)
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }))
  expect(post).not.toHaveBeenCalled()
  fireEvent.click(create)
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Create snapshot" }))
  await screen.findByText("Detached local snapshots (1)")
  expect(post.mock.calls).toEqual([["/api/v1/node-projects/" + PROJECT + "/data-snapshots", "POST", { approved: true }]])
  expect(message).toHaveBeenCalledWith(expect.stringContaining("No live files changed."))
})

it("keeps creation disabled when stopped ownership has not been verified", async () => {
  display(async url => url.endsWith("/data-scope") ? scope : { ...index, snapshotCreationEnabled: true })
  const button = await screen.findByRole("button", { name: "Create snapshot" })
  expect((button as HTMLButtonElement).disabled).toBe(true)
})

it("prepares missing private data only after explicit confirmation and reads back storage", async () => {
  const prepared = {
    ...scope,
    data: { ...scope.data, state: "owned-private", categories: {
      uploads: { ...scope.data.categories.uploads, directoryCount: 1 },
      db: { ...scope.data.categories.db, directoryCount: 1 },
      state: { ...scope.data.categories.state, directoryCount: 1 },
    } },
    recovery: { ...scope.recovery, status: "ownership-unverified", requirements: {
      ...scope.recovery.requirements, dataOwned: true,
    } },
  }
  let created = false
  const requests = vi.fn(async (url: string, method?: "POST", body?: unknown) => {
    if (url.endsWith("/data-scope") && method === "POST") {
      expect(body).toEqual({ approved: true })
      created = true
      return { data: prepared.data }
    }
    if (url.endsWith("/data-scope")) return created ? prepared : scope
    if (url.endsWith("/data-snapshots")) return index
    throw new Error("Unexpected request " + url)
  })
  display(requests)
  fireEvent.click(await screen.findByRole("button", { name: "Prepare private storage" }))
  const dialog = await screen.findByRole("dialog", { name: "Prepare private data storage" })
  expect(created).toBe(false)
  fireEvent.click(within(dialog).getByRole("button", { name: "Prepare storage" }))
  await screen.findByText("Storage: owned private directory verified.")
  expect(requests.mock.calls.filter(([, method]) => method === "POST")).toHaveLength(1)
  expect(screen.queryByRole("button", { name: "Prepare private storage" })).toBeNull()
})

it("uses peer cards for standalone storage, migration and SQLite without starting an inspection", async () => {
  const requests = vi.fn(async (url: string) => url.endsWith("/data-scope") ? scope : index)
  const action = (fn: () => Promise<void>) => { void fn().catch(() => undefined) }
  render(<NodeDataPanel standalone projectId={PROJECT} ownerAuthorized busy={false}
    getJson={requests} action={action} migrationReleases={[]} />)
  const storage = screen.getByRole("heading", { name: "Application data" }).closest('[data-slot="card"]')
  const sqlite = screen.getByRole("heading", { name: "SQLite Studio" }).closest('[data-slot="card"]')
  expect(storage).not.toBeNull()
  expect(sqlite).not.toBeNull()
  expect(storage?.contains(sqlite)).toBe(false)
  expect(requests).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole("button", { name: "Inspect data storage" }))
  const migration = (await screen.findByRole("heading", { name: "Project migration" })).closest('[data-slot="card"]')
  expect(migration).not.toBeNull()
  expect(storage?.contains(migration)).toBe(false)
  expect(screen.getByRole("button", { name: "Browse databases" }).closest('[data-slot="card"]')).toBe(sqlite)
  expect(requests.mock.calls.map(([url]) => url.split("/").at(-1)).sort()).toEqual(["data-scope", "data-snapshots"])
})
