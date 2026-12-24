import { afterEach, describe, expect, it, vi } from "vitest"
import { act, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { TermuxFileExplorer } from "@/app/termux/full-files"
import { buildCopyPlan, checkCopyListings } from "@/app/termux/file-copy"

afterEach(() => vi.unstubAllGlobals())

const sourceEntries = [
  { name: "a.txt", kind: "file" as const, bytes: 2 },
  { name: "b.txt", kind: "file" as const, bytes: 3 },
  { name: "c.txt", kind: "file" as const, bytes: 4 },
  { name: "archive", kind: "directory" as const, bytes: 0 },
  { name: "link", kind: "link" as const, bytes: 0 },
  { name: "large.bin", kind: "file" as const, bytes: 1024 * 1024 + 1 },
]

function fixture(options: { collision?: boolean; changedSource?: boolean; failAt?: number; holdFirst?: Promise<void> } = {}) {
  const posts: Record<string, unknown>[] = []
  let reviewing = false
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      posts.push(JSON.parse(String(init.body)) as Record<string, unknown>)
      if (posts.length === 1 && options.holdFirst) await options.holdFirst
      return { ok: true, json: async () => posts.length === options.failAt ? {} : { changed: true } }
    }
    const params = new URL(url, "http://localhost").searchParams
    if (params.get("mode") === "file-roots")
      return { ok: true, json: async () => ({ roots: [{ id: "home", available: true }] }) }
    const path = params.get("path") ?? ""
    const entries = params.get("root") !== "home" ? [] : path === "archive"
      ? options.collision ? [sourceEntries[0]] : []
      : reviewing && options.changedSource ? sourceEntries.map(entry =>
        entry.name === "a.txt" ? { ...entry, bytes: 5 } : entry) : sourceEntries
    return { ok: true, json: async () => ({ path, entries, truncated: false }) }
  }))
  return { posts, review: () => { reviewing = true } }
}

async function prepareCopy(names = ["a.txt", "b.txt"]) {
  const user = userEvent.setup()
  await screen.findByRole("button", { name: "Select a.txt for copy or ZIP" })
  for (const name of names) await user.click(screen.getByRole("button", { name: "Select " + name + " for copy or ZIP" }))
  await user.type(screen.getByLabelText("Copy destination directory"), "archive")
  await user.click(screen.getByRole("button", { name: "Copy selected files" }))
  const dialog = await screen.findByRole("dialog", { name: "Copy selected files" })
  return { user, dialog }
}

describe("File Manager selected-file copy", () => {
  it("only selects eligible files and copies in order after confirmation", async () => {
    const f = fixture()
    render(<TermuxFileExplorer />)
    const { user, dialog } = await prepareCopy()
    expect(screen.queryByRole("button", { name: "Select archive for copy or ZIP" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Select link for copy or ZIP" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Select large.bin for copy or ZIP" })).toBeNull()
    expect(f.posts).toHaveLength(0)
    await user.click(within(dialog).getByRole("button", { name: "Copy files" }))
    await screen.findByText("Copied 2/2 files to archive: a.txt, b.txt")
    expect(f.posts).toEqual([
      { action: "full-file", name: "copy", root: "home", path: "a.txt", destination: "archive/a.txt" },
      { action: "full-file", name: "copy", root: "home", path: "b.txt", destination: "archive/b.txt" },
    ])
    await waitFor(() => expect(screen.queryByLabelText("Copy destination directory")).toBeNull())
  })

  it("refuses a stale source or existing destination before any copy", async () => {
    for (const options of [{ collision: true }, { changedSource: true }]) {
      const f = fixture(options)
      const view = render(<TermuxFileExplorer />)
      const { user, dialog } = await prepareCopy()
      f.review()
      await user.click(within(dialog).getByRole("button", { name: "Copy files" }))
      expect((await screen.findByRole("alert")).textContent).toContain("No files copied.")
      expect(f.posts).toHaveLength(0)
      view.unmount()
    }
  })

  it("clears selection on refresh and cancels an outstanding confirmation", async () => {
    const f = fixture()
    const view = render(<TermuxFileExplorer />)
    await prepareCopy()
    view.rerender(<TermuxFileExplorer refreshToken={1} />)
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(screen.queryByLabelText("Copy destination directory")).toBeNull()
    expect(screen.getByRole("button", { name: "Select a.txt for copy or ZIP" }).getAttribute("aria-pressed")).toBe("false")
    expect(f.posts).toHaveLength(0)
  })

  it("reports partial and uncertain results without retrying", async () => {
    const f = fixture({ failAt: 2 })
    render(<TermuxFileExplorer />)
    const { user, dialog } = await prepareCopy(["a.txt", "b.txt", "c.txt"])
    await user.click(within(dialog).getByRole("button", { name: "Copy files" }))
    await screen.findByText("Copied 1/3 files to archive: a.txt. Not attempted: 1")
    expect((await screen.findByRole("alert")).textContent).toContain("Copy result unconfirmed: b.txt")
    expect(f.posts.map(post => post.path)).toEqual(["a.txt", "b.txt"])
  })

  it("stops future copies while retaining the current acknowledgement", async () => {
    let finish!: () => void
    const pending = new Promise<void>(resolve => { finish = resolve })
    const f = fixture({ holdFirst: pending })
    render(<TermuxFileExplorer />)
    const { user, dialog } = await prepareCopy()
    await user.click(within(dialog).getByRole("button", { name: "Copy files" }))
    await waitFor(() => expect(f.posts).toHaveLength(1))
    await user.click(screen.getByRole("button", { name: "Stop copy" }))
    await act(async () => { finish(); await pending })
    await screen.findByText("Copied 1/2 files to archive: a.txt. Not attempted: 1. Copy stopped.")
    expect(f.posts).toHaveLength(1)
  })

  it("refuses foreign or same-folder destinations and unsupported selection", () => {
    for (const path of ["../archive", "/archive", "a/../archive", "a\\archive", "docs"])
      expect(() => buildCopyPlan("docs", path, sourceEntries, ["a.txt"])).toThrow()
    expect(() => buildCopyPlan("", "archive", sourceEntries, ["link"])).toThrow()
    expect(() => buildCopyPlan("", "archive", sourceEntries, ["a.txt", "a.txt"])).toThrow()
    const plan = buildCopyPlan("", "archive", sourceEntries, ["a.txt"])
    expect(() => checkCopyListings(plan, "", "archive",
      { path: "", entries: sourceEntries, truncated: false },
      { path: "archive", entries: [], truncated: true })).toThrow()
  })
})
