import { afterEach, describe, expect, it, vi } from "vitest"
import { act, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { TermuxFileExplorer } from "@/app/termux/full-files"
import { browse } from "@/app/termux/file-transport"

afterEach(() => vi.unstubAllGlobals())

describe("File Manager multi-file import", () => {
  it("imports multiple files sequentially into the selected directory and refreshes it once", async () => {
    const user = userEvent.setup()
    const posts: Record<string, unknown>[] = []
    const requests: string[] = []
    const calls = vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        posts.push(JSON.parse(String(options.body)) as Record<string, unknown>)
        requests.push("post")
        return { ok: true, json: async () => ({ changed: true }) }
      }
      if (url.includes("mode=file-roots"))
        return { ok: true, json: async () => ({ roots: [{ id: "home", available: true }] }) }
      const params = new URL(url, "http://localhost").searchParams
      if (params.get("path") === "docs") requests.push("browse")
      return { ok: true, json: async () => ({
        path: params.get("path") ?? "", entries: params.get("path") === "docs" ? [] :
          [{ name: "docs", kind: "directory", bytes: 0 }], truncated: false,
      }) }
    })
    vi.stubGlobal("fetch", calls)
    render(<TermuxFileExplorer />)
    await user.click(await screen.findByRole("button", { name: "Open folder docs" }))
    await screen.findByText("No files in this directory.")
    requests.length = 0
    await user.upload(screen.getByLabelText("Import Termux file"), [
      new File(["a"], "a.txt"), new File(["b"], "b.txt"),
    ])
    await screen.findByText("Imported 2/2 files: a.txt, b.txt")
    await waitFor(() => expect(requests).toEqual(["post", "post", "browse"]))
    expect(posts).toEqual([
      { action: "full-file", name: "upload", root: "home", path: "docs/a.txt", base64: "YQ==" },
      { action: "full-file", name: "upload", root: "home", path: "docs/b.txt", base64: "Yg==" },
    ])
  })

  it("stops a batch on an unconfirmed response and reports remaining files without retrying", async () => {
    const user = userEvent.setup()
    const posts: string[] = []
    vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        posts.push(JSON.parse(String(options.body)).path as string)
        return { ok: true, json: async () => posts.length === 1 ? { changed: true } : {} }
      }
      return { ok: true, json: async () => url.includes("mode=file-roots")
        ? { roots: [{ id: "home", available: true }] }
        : { path: "", entries: [], truncated: false } }
    }))
    render(<TermuxFileExplorer />)
    await screen.findByText("No files in this directory.")
    await user.upload(screen.getByLabelText("Import Termux file"), [
      new File(["a"], "a.txt"), new File(["b"], "b.txt"), new File(["c"], "c.txt"),
    ])
    await screen.findByText("Imported 1/3 files: a.txt. Not attempted: 1")
    expect((await screen.findByRole("alert")).textContent).toContain("Upload result unconfirmed: b.txt")
    expect(posts).toEqual(["a.txt", "b.txt"])
  })

  it("cancels the remaining files while preserving the in-flight acknowledgement", async () => {
    const user = userEvent.setup()
    const posts: string[] = []
    let finish!: () => void
    const pending = new Promise<void>(resolve => { finish = resolve })
    vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        posts.push(JSON.parse(String(options.body)).path as string)
        await pending
        return { ok: true, json: async () => ({ changed: true }) }
      }
      return { ok: true, json: async () => url.includes("mode=file-roots")
        ? { roots: [{ id: "home", available: true }] }
        : { path: "", entries: [], truncated: false } }
    }))
    render(<TermuxFileExplorer />)
    await screen.findByText("No files in this directory.")
    await user.upload(screen.getByLabelText("Import Termux file"), [
      new File(["a"], "a.txt"), new File(["b"], "b.txt"),
    ])
    await waitFor(() => expect(posts).toEqual(["a.txt"]))
    await user.click(screen.getByRole("button", { name: "Stop import" }))
    expect(screen.getByRole("button", { name: "Stopping import…" }).hasAttribute("disabled")).toBe(true)
    finish()
    await screen.findByText("Imported 1/2 files: a.txt. Not attempted: 1. Import stopped.")
    expect(posts).toEqual(["a.txt"])
  })

  it("stops further uploads when the File Manager is left during a pending request", async () => {
    const user = userEvent.setup()
    const posts: string[] = []
    let finish!: () => void
    const pending = new Promise<void>(resolve => { finish = resolve })
    vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        posts.push(JSON.parse(String(options.body)).path as string)
        await pending
        return { ok: true, json: async () => ({ changed: true }) }
      }
      return { ok: true, json: async () => url.includes("mode=file-roots")
        ? { roots: [{ id: "home", available: true }] }
        : { path: "", entries: [], truncated: false } }
    }))
    const view = render(<TermuxFileExplorer />)
    await screen.findByText("No files in this directory.")
    await user.upload(screen.getByLabelText("Import Termux file"), [
      new File(["a"], "a.txt"), new File(["b"], "b.txt"),
    ])
    await waitFor(() => expect(posts).toEqual(["a.txt"]))
    view.unmount()
    await act(async () => { finish(); await pending })
    expect(posts).toEqual(["a.txt"])
  })

  it("rejects duplicate names and excessive count or aggregate size before any request", async () => {
    const user = userEvent.setup()
    const posts = vi.fn()
    vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") posts(options)
      return { ok: true, json: async () => url.includes("mode=file-roots")
        ? { roots: [{ id: "home", available: true }] }
        : { path: "", entries: [], truncated: false } }
    }))
    render(<TermuxFileExplorer />)
    await screen.findByText("No files in this directory.")
    const input = screen.getByLabelText("Import Termux file")
    await user.upload(input, [new File(["a"], "same.txt"), new File(["b"], "SAME.txt")])
    expect((await screen.findByRole("alert")).textContent).toContain("Duplicate filenames")
    await user.upload(input, Array.from({ length: 11 }, (_, i) => new File(["a"], i + ".txt")))
    expect((await screen.findByRole("alert")).textContent).toContain("Maximum 10 files")
    const bytes = new Uint8Array(2 * 1024 * 1024)
    await user.upload(input, Array.from({ length: 5 }, (_, i) => new File([bytes], i + ".bin")))
    expect((await screen.findByRole("alert")).textContent).toContain("Maximum total import is 8 MiB")
    expect(posts).not.toHaveBeenCalled()
  })
})

describe("File Manager response attestation", () => {
  it("rejects malformed or wrong-directory listings without inventing entries", async () => {
    const entry = { name: "a.txt", kind: "file", bytes: 1 }
    const valid = { path: "docs", entries: [entry], truncated: false }
    for (const data of [
      null, { ...valid, path: "other" }, { ...valid, truncated: undefined },
      { ...valid, entries: [null] }, { ...valid, entries: [entry, entry] },
      { ...valid, entries: [{ ...entry, name: "../a.txt" }] },
      { ...valid, entries: [{ ...entry, bytes: -1 }] },
      { ...valid, entries: [{ ...entry, bytes: 1.5 }] },
    ]) {
      vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => data })))
      await expect(browse("home", "docs")).rejects.toThrow("Invalid file listing")
    }
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => valid })))
    await expect(browse("home", "docs")).resolves.toEqual(valid)
  })

  it("does not claim a directory mutation succeeded without changed:true", async () => {
    const user = userEvent.setup()
    const posts: Record<string, unknown>[] = []
    let confirmed = false
    vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        posts.push(JSON.parse(String(options.body)) as Record<string, unknown>)
        return { ok: true, json: async () => ({ changed: confirmed }) }
      }
      return { ok: true, json: async () => url.includes("mode=file-roots")
        ? { roots: [{ id: "home", available: true }] }
        : { path: new URL(url, "http://localhost").searchParams.get("path") ?? "", entries: [], truncated: false } }
    }))
    render(<TermuxFileExplorer />)
    await screen.findByText("No files in this directory.")
    await user.type(screen.getByLabelText("Termux file source"), "docs")
    await user.click(screen.getByRole("button", { name: "New directory" }))
    await user.click(within(await screen.findByRole("dialog", { name: "Create directory" }))
      .getByRole("button", { name: "Create directory" }))
    expect((await screen.findByRole("alert")).textContent).toContain("mkdir result unconfirmed")
    expect(screen.queryByText("mkdir completed")).toBeNull()
    expect(posts).toHaveLength(1)
    confirmed = true
    await user.click(screen.getByRole("button", { name: "New directory" }))
    await user.click(within(await screen.findByRole("dialog", { name: "Create directory" }))
      .getByRole("button", { name: "Create directory" }))
    await screen.findByText("mkdir completed")
    expect(posts).toHaveLength(2)
  })
})
