import { afterEach, expect, it, vi } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NodeBackupPanel } from "@/app/projects/node-backup-panel"
import { TermuxFileExplorer } from "@/app/termux/full-files"

const snapshot = "a".repeat(64)
const sha = "b".repeat(64)
const name = "node-backup-01234567-89ab-cdef-0123-456789abcdef-" + sha + ".tar"
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

it("exports the chosen Node snapshot directly from its action menu", async () => {
  const user = userEvent.setup()
  const message = vi.fn()
  const getJson = vi.fn(async (url: string, method?: "POST", body?: unknown) => {
    if (url.endsWith("/snapshots")) return { snapshots: [{ id: snapshot, time: "2026-12-04T00:00:00Z" }] }
    if (url.endsWith("/export")) {
      expect(method).toBe("POST")
      expect(body).toEqual({ approved: true, snapshot })
      return { backupExported: true, snapshot, copiedSnapshot: "c".repeat(64), name, sha256: sha, bytes: 3297280 }
    }
    return { backup: { initialized: true, repositoryPresent: true, keyPresent: true }, backupsEnabled: true }
  })
  render(<NodeBackupPanel catalogReady ownerAuthorized busy={false} autoInspect standalone
    getJson={getJson} action={fn => { void fn() }} onMessage={message} />)
  await screen.findByText("1 verified snapshot entries")
  const button = screen.getByRole("button", { name: "Actions for snapshot " + snapshot.slice(0, 12) })
  expect(screen.queryByLabelText("Approve Node Restic operation")).toBeNull()
  expect(getJson.mock.calls.filter(call => call[1] === "POST")).toHaveLength(0)
  await user.click(button)
  await user.click(await screen.findByRole("menuitem", { name: "Export" }))
  await waitFor(() => expect(message).toHaveBeenCalledWith(
    "Verified local archive saved in File Manager / Termux Home / PocketHost-Backups."))
  expect(getJson.mock.calls.filter(call => call[1] === "POST")).toHaveLength(1)
})

it.each([name, name.replace("node-backup-", "node-migration-")])("requests native archive download for %s", async (name) => {
  const user = userEvent.setup()
  const clicked = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    expect(this.href).toContain("mode=backup-download")
    expect(new URL(this.href).searchParams.get("path")).toBe("PocketHost-Backups/" + name)
    expect(this.download).toBe(name)
  })
  const requests = vi.fn(async (url: string, opts?: RequestInit) => {
    expect(opts?.method).not.toBe("POST")
    if (url.includes("mode=file-roots")) return { ok: true, json: async () => ({ roots: [{ id: "home", available: true }] }) }
    const folder = new URL(url, "http://localhost").searchParams.get("path")
    const entries = folder === "PocketHost-Backups"
      ? [{ name, kind: "file", bytes: 3297280 }]
      : folder === "" ? [{ name: "PocketHost-Backups", kind: "directory", bytes: 0 }] : []
    return { ok: true, json: async () => ({ path: folder, entries, truncated: false }) }
  })
  vi.stubGlobal("fetch", requests)
  render(<TermuxFileExplorer />)
  await user.click(await screen.findByRole("button", { name: "Open folder PocketHost-Backups" }))
  await user.click(await screen.findByRole("button", { name: "Actions for " + name }))
  await user.click(await screen.findByRole("menuitem", { name: "Download" }))
  expect(clicked).toHaveBeenCalledOnce()
  expect(requests.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(0)
  expect(await screen.findByText("Download requested for " + name)).toBeTruthy()
})

it("deletes only the confirmed snapshot and reads the remaining inventory", async () => {
  const user = userEvent.setup()
  const other = "d".repeat(64)
  const time = "2026-12-04T00:00:00Z"
  let deleted = false
  const getJson = vi.fn(async (url: string, method?: "POST", body?: unknown) => {
    if (url.endsWith("/snapshots")) return { snapshots: deleted ? [{ id: other, time }] : [
      { id: snapshot, time, logicalBytes: 1048576 }, { id: other, time }] }
    if (url.endsWith("/delete")) {
      expect(method).toBe("POST")
      expect(body).toEqual({ approved: true, snapshot })
      deleted = true
      return { snapshotDeleted: true, snapshot }
    }
    return { backup: { initialized: true, repositoryPresent: true, keyPresent: true }, backupsEnabled: true }
  })
  const message = vi.fn()
  render(<NodeBackupPanel catalogReady ownerAuthorized busy={false} autoInspect standalone
    getJson={getJson} action={fn => { void fn() }} onMessage={message} />)
  await screen.findByText("2 verified snapshot entries")
  expect(screen.getByText("1.0 MiB")).toBeTruthy()
  const label = "Actions for snapshot " + snapshot.slice(0, 12)
  await user.click(screen.getByRole("button", { name: label }))
  await user.click(await screen.findByRole("menuitem", { name: "Delete snapshot" }))
  const dialog = await screen.findByRole("dialog", { name: "Delete Node snapshot" })
  expect(getJson.mock.calls.filter(call => call[1] === "POST")).toHaveLength(0)
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }))
  await waitFor(() => expect(screen.getByRole("button", { name: label }).getAttribute("aria-expanded")).toBe("false"))
  await user.click(screen.getByRole("button", { name: label }))
  await user.click(await screen.findByRole("menuitem", { name: "Delete snapshot" }))
  await user.click(within(await screen.findByRole("dialog", { name: "Delete Node snapshot" })).getByRole("button", { name: "Delete" }))
  await screen.findByText("1 verified snapshot entries")
  expect(screen.queryByRole("button", { name: label })).toBeNull()
  expect(screen.getByText(other.slice(0, 12))).toBeTruthy()
  expect(getJson.mock.calls.filter(call => call[1] === "POST")).toHaveLength(1)
  expect(message).toHaveBeenCalledWith("Node snapshot deleted.")
})

it("recovers from a bounded ordinary File Manager export and permits one new download", async () => {
  const user = userEvent.setup()
  const controller = new AbortController()
  const retryController = new AbortController()
  const deadline = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => controller.signal)
  const clicked = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {})
  const nativeUrl = URL
  vi.stubGlobal("URL", Object.assign(class extends nativeUrl {}, {
    createObjectURL: vi.fn(() => "blob:local-export"),
    revokeObjectURL: vi.fn(),
  }))
  const file = "sample.bin"
  let exports = 0
  const requests = vi.fn(async (url: string, opts?: RequestInit) => {
    if (opts?.method === "POST") {
      expect(JSON.parse(String(opts.body))).toEqual({ action: "full-file", name: "export", root: "home", path: file })
      expect(opts.signal).toBe(exports === 0 ? controller.signal : retryController.signal)
      expect(deadline).toHaveBeenLastCalledWith(10_000)
      exports++
      if (exports === 1) return new Promise<never>((_, reject) => {
        opts.signal?.addEventListener("abort", () => reject(opts.signal?.reason), { once: true })
      })
      return { ok: true, json: async () => ({ name: file, base64: "YQ==" }) }
    }
    if (url.includes("mode=file-roots")) return { ok: true, json: async () => ({ roots: [{ id: "home", available: true }] }) }
    return { ok: true, json: async () => ({ path: "", entries: [{ name: file, kind: "file", bytes: 1 }], truncated: false }) }
  })
  vi.stubGlobal("fetch", requests)
  render(<TermuxFileExplorer />)
  const action = await screen.findByRole("button", { name: "Actions for " + file })
  await user.click(action)
  await user.click(await screen.findByRole("menuitem", { name: "Download" }))
  await waitFor(() => expect(exports).toBe(1))
  controller.abort(new DOMException("Test deadline elapsed", "TimeoutError"))
  expect(await screen.findByText("Cannot export this file.")).toBeTruthy()
  expect(clicked).not.toHaveBeenCalled()
  expect(exports).toBe(1)
  deadline.mockImplementation(() => retryController.signal)
  await user.click(action)
  await user.click(await screen.findByRole("menuitem", { name: "Download" }))
  expect(await screen.findByText("Exported " + file)).toBeTruthy()
  expect(clicked).toHaveBeenCalledOnce()
  expect(exports).toBe(2)
})
