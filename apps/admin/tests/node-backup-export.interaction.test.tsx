import { afterEach, expect, it, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NodeBackupPanel } from "@/app/projects/node-backup-panel"
import { TermuxFileExplorer } from "@/app/termux/full-files"

const snapshot = "a".repeat(64)
const sha = "b".repeat(64)
const name = "node-backup-01234567-89ab-cdef-0123-456789abcdef-" + sha + ".tar"
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

it("exports only a selected, explicitly approved Node snapshot and consumes approval", async () => {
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
  const button = screen.getByRole("button", { name: "Export Node snapshot" })
  expect(button.hasAttribute("disabled")).toBe(true)
  await user.selectOptions(screen.getByLabelText("Node snapshot"), snapshot)
  await user.click(screen.getByLabelText("Approve Node Restic operation"))
  expect(button.hasAttribute("disabled")).toBe(false)
  await user.click(button)
  await waitFor(() => expect(message).toHaveBeenCalledWith(
    "Verified local archive saved in File Manager / Termux Home / PocketHost-Backups."))
  expect(button.hasAttribute("disabled")).toBe(true)
  expect(getJson.mock.calls.filter(call => call[1] === "POST")).toHaveLength(1)
})

it("requests a native archive download instead of the bounded base64 transfer", async () => {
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
