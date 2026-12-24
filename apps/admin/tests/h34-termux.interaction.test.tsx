import { afterEach, describe, expect, it, vi } from "vitest"
import { act, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { TermuxFileExplorer } from "@/app/termux/full-files"
import { TermuxTerminalPanel } from "@/app/termux/terminal-panel"
import { FullTermuxBackups } from "@/app/termux/system-backups"
import { AgentApiPanel } from "@/app/termux/agent-panel"

afterEach(() => vi.unstubAllGlobals())

describe("Termux filesystem and administration", () => {
  it("does not show an empty-directory message before the first listing arrives", async () => {
    let deliverListing: (value: { path: string; entries: []; truncated: boolean }) => void = () => {}
    const pending = new Promise<{ path: string; entries: []; truncated: boolean }>(resolve => {
      deliverListing = resolve
    })
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("mode=file-roots")
      ? { ok: true, json: async () => ({ roots: [{ id: "home", available: true }] }) }
      : { ok: true, json: async () => pending }))
    render(<TermuxFileExplorer />)
    expect(screen.getByText("Loading directory…")).toBeTruthy()
    expect(screen.queryByText("No files in this directory.")).toBeNull()
    deliverListing({ path: "", entries: [], truncated: false })
    expect(await screen.findByText("No files in this directory.")).toBeTruthy()
    expect(screen.queryByText("Loading directory…")).toBeNull()
  })

  it("does not report a successful upload as failed when the follow-up listing fails", async () => {
    const user = userEvent.setup()
    let uploaded = false
    const calls = vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        uploaded = true
        return { ok: true, json: async () => ({ changed: true }) }
      }
      if (url.includes("mode=file-roots"))
        return { ok: true, json: async () => ({ roots: [{ id: "home", available: true }] }) }
      if (uploaded) return { ok: false }
      return { ok: true, json: async () => ({
        path: "", entries: [{ name: "note.txt", kind: "file", bytes: 8 }], truncated: false,
      }) }
    })
    vi.stubGlobal("fetch", calls)
    render(<TermuxFileExplorer />)
    await screen.findByText(/note.txt \(8 B\)/)
    await user.upload(screen.getByLabelText("Import Termux file"),
      new File(["hello"], "uploaded.txt", { type: "text/plain" }))
    await screen.findByText("Imported uploaded.txt")
    expect(screen.getByRole("alert").textContent).toContain("directory refresh failed")
    expect(screen.queryByText("Upload failed or destination exists.")).toBeNull()
    expect(calls.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(1)
  })

  it("browses real named roots and saves a text file with typed intent", async () => {
    const user = userEvent.setup()
    const calls = vi.fn(async (url: string, opts?: RequestInit) => {
      if (opts?.method === "POST")
        return { ok: true, json: async () => ({ changed: true }) }
      if (url.includes("mode=file-roots"))
        return { ok: true, json: async () => ({ roots: [
          { id: "home", available: true }, { id: "prefix", available: true },
          { id: "shared", available: false },
        ] }) }
      return { ok: true, json: async () => ({
        path: "", entries: [{ name: "note.md", kind: "file", bytes: 8 }], truncated: false,
      }) }
    })
    vi.stubGlobal("fetch", calls)
    render(<TermuxFileExplorer />)
    await screen.findByText(/note.md \(8 B\)/)
    await user.type(screen.getByLabelText("Termux file source"), "new.md")
    await user.click(screen.getByRole("button", { name: "New / Edit text file" }))
    await user.type(screen.getByLabelText("Termux text editor"), "Hello Termux")
    await user.click(screen.getByRole("button", { name: "Save text" }))
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save text" }))
    await screen.findByText("save completed")
    const posts = calls.mock.calls.filter(call => call[1]?.method === "POST")
    expect(posts).toHaveLength(1)
    expect(JSON.parse(String(posts[0]![1]?.body))).toMatchObject({
      action: "full-file", name: "save", root: "home", path: "new.md", content: "Hello Termux",
    })
  })
  it("keeps the current directory when Refresh reloads file inventory", async () => {
    const user = userEvent.setup()
    const calls = vi.fn(async (url: string) => {
      if (url.includes("mode=file-roots"))
        return { ok: true, json: async () => ({ roots: [{ id: "home", available: true }] }) }
      const params = new URL(url, "http://localhost").searchParams
      return { ok: true, json: async () => ({
        path: params.get("path") ?? "",
        entries: params.get("root") === "home" && params.get("path") === ""
          ? [{ name: "Projects", kind: "directory", bytes: 0 }]
          : params.get("path") === "Projects"
            ? [{ name: "source.md", kind: "file", bytes: 8 }] : [],
        truncated: false,
      }) }
    })
    vi.stubGlobal("fetch", calls)
    const view = render(<TermuxFileExplorer />)
    await user.click(await screen.findByRole("button", { name: "Projects" }))
    expect(await screen.findByRole("button", { name: "Open file source.md" })).toBeTruthy()
    const requestsAtProject = () => calls.mock.calls.filter(call =>
      new URL(call[0], "http://localhost").searchParams.get("path") === "Projects").length
    const before = requestsAtProject()
    view.rerender(<TermuxFileExplorer refreshToken={1} />)
    await waitFor(() => expect(requestsAtProject()).toBeGreaterThan(before))
    expect(screen.getByRole("button", { name: "Open file source.md" })).toBeTruthy()
  })

  it("shows readable locations and hides shortcuts absent or inaccessible on device", async () => {
    const user = userEvent.setup()
    const calls = vi.fn(async (url: string) => {
      if (url.includes("mode=file-roots"))
        return { ok: true, json: async () => ({ roots: [
          { id: "home", available: true },
          { id: "prefix", available: true },
          { id: "shared", available: true },
        ] }) }
      const params = new URL(url, "http://localhost").searchParams
      const root = params.get("root")
      const path = params.get("path")
      if (root === "shared" && path === "Download") return { ok: false }
      const entries = path === "" && root === "home"
        ? [{ name: "Projects", kind: "directory", bytes: 0 }]
        : path === "" && root === "shared"
          ? [{ name: "Download", kind: "directory", bytes: 0 },
            { name: "Documents", kind: "directory", bytes: 0 }] : []
      return { ok: true, json: async () => ({ path, entries, truncated: false }) }
    })
    vi.stubGlobal("fetch", calls)
    render(<TermuxFileExplorer />)
    const select = screen.getByRole("combobox", { name: "Location" }) as HTMLSelectElement
    expect(Array.from(select.options).map(option => option.textContent)).toEqual([
      "Termux Home", "Termux System", "Phone Storage",
    ])
    expect(screen.queryByRole("button", { name: "Workspace" })).toBeNull()
    expect(await screen.findByRole("button", { name: "Projects" })).toBeTruthy()
    expect(await screen.findByRole("button", { name: "Documents" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Downloads" })).toBeNull()
    await user.click(screen.getByRole("button", { name: "Documents" }))
    await waitFor(() => expect(calls.mock.calls.some(call =>
      new URL(call[0], "http://localhost").searchParams.get("path") === "Documents" &&
      new URL(call[0], "http://localhost").searchParams.get("root") === "shared")).toBe(true))
    expect(select.value).toBe("shared")
    expect(screen.getByRole("button", { name: "Phone Storage" })).toBeTruthy()
  })

  it("does not manufacture shortcuts for files, links, or missing roots", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("mode=file-roots"))
        return { ok: true, json: async () => ({ roots: [
          { id: "home", available: true }, { id: "shared", available: false },
        ] }) }
      const params = new URL(url, "http://localhost").searchParams
      if (params.get("root") === "shared") return { ok: false }
      return { ok: true, json: async () => ({
        path: "", entries: [{ name: "Projects", kind: "link", bytes: 0 }],
        truncated: false,
      }) }
    }))
    render(<TermuxFileExplorer />)
    await screen.findByText(/Projects \(link\)/)
    await waitFor(() => expect(screen.queryByRole("navigation", { name: "Quick locations" })).toBeNull())
    expect(screen.queryByRole("button", { name: "Projects" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Downloads" })).toBeNull()
  })

  it("does not mistake a successful save followed by failed listing for a failed save", async () => {
    const user = userEvent.setup()
    let saved = false
    const calls = vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        saved = true
        return { ok: true, json: async () => ({ changed: true }) }
      }
      if (url.includes("file-roots")) return { ok: true, json: async () => ({ roots: [{ id: "home", available: true }] }) }
      if (saved) return { ok: false }
      return { ok: true, json: async () => ({
        path: "", entries: [{ name: "note.txt", kind: "file", bytes: 8 }], truncated: false,
      }) }
    })
    vi.stubGlobal("fetch", calls)
    render(<TermuxFileExplorer />)
    await screen.findByText(/note.txt \(8 B\)/)
    await user.type(screen.getByLabelText("Termux file source"), "new.txt")
    await user.click(screen.getByRole("button", { name: "New / Edit text file" }))
    await user.type(screen.getByLabelText("Termux text editor"), "test")
    await user.click(screen.getByRole("button", { name: "Save text" }))
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save text" }))
    await screen.findByText("save completed")
    expect(screen.getByRole("alert").textContent).toContain("directory refresh failed")
    expect(calls.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(1)
  })

  it("clears stale editor text when switching the file path", async () => {
    const user = userEvent.setup()
    const posts: Record<string, unknown>[] = []
    vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        const payload = JSON.parse(String(options.body)) as Record<string, unknown>
        posts.push(payload)
        return { ok: true, json: async () =>
          payload.name === "read" ? { content: "Previous file text" } : { changed: true } }
      }
      if (url.includes("mode=file-roots")) return { ok: true, json: async () => ({
        roots: [{ id: "home", available: true }, { id: "prefix", available: true }],
      }) }
      return { ok: true, json: async () => ({
        path: "", entries: [{ name: "old.txt", kind: "file", bytes: 18 }], truncated: false,
      }) }
    }))
    render(<TermuxFileExplorer />)
    await screen.findByText(/old.txt \(18 B\)/)
    await user.click(screen.getByRole("button", { name: "Open file old.txt" }))
    expect((screen.getByLabelText("Termux text editor") as HTMLTextAreaElement).value)
      .toBe("Previous file text")
    const source = screen.getByLabelText("Termux file source")
    await user.clear(source)
    await user.type(source, "new.txt")
    expect(screen.queryByLabelText("Termux text editor")).toBeNull()
    await user.click(screen.getByRole("button", { name: "New / Edit text file" }))
    expect((screen.getByLabelText("Termux text editor") as HTMLTextAreaElement).value)
      .toBe("")
    await user.type(screen.getByLabelText("Termux text editor"), "New file text")
    await user.click(screen.getByRole("button", { name: "Save text" }))
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save text" }))
    expect(posts.find(item => item.name === "save")).toMatchObject({
      action: "full-file", root: "home", path: "new.txt", content: "New file text",
    })
  })
  it("opens folders by row click and navigates with breadcrumbs", async () => {
    const user = userEvent.setup()
    const calls = vi.fn(async (url: string) => url.includes("mode=file-roots")
      ? { ok: true, json: async () => ({ roots: [{ id: "home", available: true }] }) }
      : { ok: true, json: async () => ({
        path: new URL(url, "http://localhost").searchParams.get("path") ?? "",
        entries: url.includes("path=docs")
          ? [{ name: "readme.md", kind: "file", bytes: 5 }]
          : [{ name: "docs", kind: "directory", bytes: 0 }],
        truncated: false,
      }) })
    vi.stubGlobal("fetch", calls)
    render(<TermuxFileExplorer />)
    await user.click(await screen.findByRole("button", { name: "Open folder docs" }))
    expect(await screen.findByRole("button", { name: "Open file readme.md" })).toBeTruthy()
    await user.click(screen.getByRole("button", { name: "Termux Home" }))
    expect(await screen.findByRole("button", { name: "Open folder docs" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Open" })).toBeNull()
  })

  it("stages copy through the file menu and uses the destination path unchanged", async () => {
    const user = userEvent.setup()
    const posts: Record<string, unknown>[] = []
    vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        posts.push(JSON.parse(String(options.body)) as Record<string, unknown>)
        return { ok: true, json: async () => ({ changed: true }) }
      }
      if (url.includes("mode=file-roots"))
        return { ok: true, json: async () => ({ roots: [{ id: "home", available: true }] }) }
      return { ok: true, json: async () => ({
        path: "", entries: [{ name: "memo.txt", kind: "file", bytes: 3 }], truncated: false,
      }) }
    }))
    render(<TermuxFileExplorer />)
    await user.click(await screen.findByRole("button", { name: "Actions for memo.txt" }))
    await user.click(await screen.findByRole("menuitem", { name: "Copy to…" }))
    expect(posts).toHaveLength(0)
    await user.type(screen.getByLabelText("Termux destination"), "archive/memo.txt")
    await user.click(screen.getByRole("button", { name: "Copy" }))
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Copy" }))
    await screen.findByText("copy completed")
    expect(posts).toHaveLength(1)
    expect(posts[0]).toMatchObject({
      action: "full-file", name: "copy", root: "home",
      path: "memo.txt", destination: "archive/memo.txt",
    })
  })

  it.each([
    ["file-absent", "This item no longer exists.", true],
    ["directory-not-empty", "The folder is not empty.", true],
    ["unconfirmed", "result unconfirmed", false],
  ] as const)("handles %s deletion without replaying it", async (reason, message, refresh) => {
    const user = userEvent.setup()
    const posts = vi.fn()
    const afterPostBrowse = vi.fn()
    vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        posts(JSON.parse(String(options.body)))
        return new Response(JSON.stringify({ error: "operation-failed-or-refused", reason }), { status: 409 })
      }
      if (url.includes("mode=file-roots"))
        return { ok: true, json: async () => ({ roots: [{ id: "home", available: true }] }) }
      if (posts.mock.calls.length && url.includes("mode=browse-root")) afterPostBrowse()
      const entries = [{ name: "keep.txt", kind: "file", bytes: 9 }]
      if (reason !== "file-absent" || !posts.mock.calls.length)
        entries.push({ name: "test.txt", kind: "file", bytes: 5 })
      return { ok: true, json: async () => ({ path: "", entries, truncated: false }) }
    }))
    render(<TermuxFileExplorer />)
    await user.click(await screen.findByRole("button", { name: "Actions for test.txt" }))
    await user.click(await screen.findByRole("menuitem", { name: "Delete file" }))
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete file" }))
    expect((await screen.findByRole("alert")).textContent).toContain(message)
    expect(posts).toHaveBeenCalledTimes(1)
    expect(posts).toHaveBeenCalledWith({
      action: "full-file", name: "delete", root: "home", path: "test.txt",
    })
    expect(afterPostBrowse).toHaveBeenCalledTimes(refresh ? 1 : 0)
    expect(await screen.findByRole("button", { name: "Open file keep.txt" })).toBeTruthy()
    if (refresh && reason === "file-absent")
      await waitFor(() => expect(screen.queryByRole("button", { name: "Open file test.txt" })).toBeNull())
    else expect(screen.getByRole("button", { name: "Open file test.txt" })).toBeTruthy()
  })

  it("requires two confirmations for folder-tree deletion and never opens links", async () => {
    const user = userEvent.setup()
    const posts = vi.fn()
    vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") posts(options)
      if (url.includes("mode=file-roots"))
        return { ok: true, json: async () => ({ roots: [{ id: "home", available: true }] }) }
      return { ok: true, json: async () => ({
        path: "", entries: [
          { name: "docs", kind: "directory", bytes: 0 },
          { name: "unsafe-link", kind: "link", bytes: 0 },
        ], truncated: false,
      }) }
    }))
    render(<TermuxFileExplorer />)
    expect(await screen.findByRole("button", { name: "Open folder docs" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Open file unsafe-link" })).toBeNull()
    await user.click(screen.getByRole("button", { name: "Actions for docs" }))
    await user.click(await screen.findByRole("menuitem", { name: "Delete folder tree" }))
    await user.click(within(await screen.findByRole("dialog", { name: "Delete folder tree" })).getByRole("button", { name: "Continue" }))
    const warning = await screen.findByRole("dialog", { name: "Permanently delete folder tree" })
    expect(within(warning).getByText(/home\/docs/)).toBeTruthy()
    await user.click(within(warning).getByRole("button", { name: "Cancel" }))
    expect(posts).not.toHaveBeenCalled()
  })

  it("opens the install flow for missing ttyd on click", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, json: async () => ({ terminal: { running: false, url: null } }),
    })))
    const onInstall = vi.fn()
    render(<TermuxTerminalPanel detected={false} onInstall={onInstall} />)
    expect(onInstall).not.toHaveBeenCalled()
    await userEvent.setup().click(await screen.findByRole("button", { name: "Install ttyd" }))
    expect(onInstall).toHaveBeenCalledTimes(1)
  })

  it("starts a ttyd session only on click and renders one automatically visible shell", async () => {
    const user = userEvent.setup()
    const calls = vi.fn(async (url: string, options?: RequestInit) => {
      expect(url).toContain("/api/v1/termux-admin")
      const started = options?.method === "POST"
      return { ok: true, json: async () => ({
        terminal: started ? { running: true, url: "/terminal/" } : { running: false, url: null },
      }) }
    })
    vi.stubGlobal("fetch", calls)
    render(<TermuxTerminalPanel detected />)
    await screen.findByText("Stopped")
    expect(screen.queryByTitle("PocketHost interactive Termux shell")).toBeNull()
    await user.click(screen.getByRole("button", { name: "Start terminal" }))
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Start terminal" }))
    await screen.findByText("Terminal running")
    const shell = screen.getByTitle("PocketHost interactive Termux shell") as HTMLIFrameElement
    expect(shell.getAttribute("src")).toBe("/terminal/")
    expect(calls.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(1)
    expect(screen.queryByRole("button", { name: /Show terminal|Hide terminal/ })).toBeNull()
    expect(screen.queryByRole("button", { name: "Start terminal" })).toBeNull()
    expect(screen.getByRole("button", { name: "Stop terminal" })).toBeTruthy()
    expect(screen.queryByLabelText(/password/i)).toBeNull()
  })

  it("restores an already-running terminal on mount without starting another shell", async () => {
    const user = userEvent.setup()
    const calls = vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method === "POST") return {
        ok: true, json: async () => ({ terminal: { running: false, url: null } }),
      }
      return { ok: true, json: async () => ({ terminal: { running: true, url: "/terminal/" } }) }
    })
    vi.stubGlobal("fetch", calls)
    render(<TermuxTerminalPanel detected={false} />)
    expect(await screen.findByTitle("PocketHost interactive Termux shell")).toBeTruthy()
    expect(screen.getByText("Terminal running")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Stop terminal" })).toBeTruthy()
    expect(screen.queryByText(/ttyd is not installed/)).toBeNull()
    expect(calls.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(0)
    await user.click(screen.getByRole("button", { name: "Stop terminal" }))
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Stop terminal" }))
    await screen.findByText("Stopped")
    expect(screen.queryByTitle("PocketHost interactive Termux shell")).toBeNull()
    expect(calls.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(1)
  })

  it("does not invent a missing ttyd installation while tool detection is pending", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, json: async () => ({ terminal: { running: false, url: null } }),
    })))
    render(<TermuxTerminalPanel />)
    await screen.findByText("Stopped")
    expect(screen.queryByText(/ttyd is not installed/)).toBeNull()
    expect(screen.getByRole("button", { name: "Start terminal" }).hasAttribute("disabled")).toBe(true)
  })

  it("preserves Stop without mounting an unavailable terminal", async () => {
    const user = userEvent.setup()
    const calls = vi.fn(async (_url: string, options?: RequestInit) => ({
      ok: true, json: async () => ({ terminal: {
        running: options?.method !== "POST", url: null,
      } }),
    }))
    vi.stubGlobal("fetch", calls)
    render(<TermuxTerminalPanel detected={false} />)
    await screen.findByText("Terminal unavailable")
    expect(screen.queryByTitle("PocketHost interactive Termux shell")).toBeNull()
    expect(screen.queryByRole("button", { name: "Start terminal" })).toBeNull()
    await user.click(screen.getByRole("button", { name: "Stop terminal" }))
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Stop terminal" }))
    await screen.findByText("Stopped")
    expect(calls.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(1)
  })
  it("refuses a URL for a stopped terminal", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, json: async () => ({ terminal: { running: false, url: "/terminal/" } }),
    })))
    render(<TermuxTerminalPanel detected />)
    await screen.findByRole("alert")
    expect(screen.queryByTitle("PocketHost interactive Termux shell")).toBeNull()
    expect(screen.getByText("Status unverified")).toBeTruthy()
  })
  it("runs selected full-home encrypted backup through fixed Restic API", async () => {
    const user = userEvent.setup()
    let initialized = false
    const snapshot = { id: "a".repeat(64), time: "2026-11-16T10:00:00.000Z", paths: ["home"] }
    const calls = vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        initialized = true
        return { ok: true, json: async () => ({ result: { exit: 0, output: "fixture" } }) }
      }
      if (url.includes("system-snapshots")) return { ok: true, json: async () => ({ snapshots: initialized ? [snapshot] : [] }) }
      return { ok: true, json: async () => ({
        restic: { initialized, repositoryPresent: initialized, keyPresent: initialized },
      }) }
    })
    vi.stubGlobal("fetch", calls)
    render(<FullTermuxBackups detected />)
    await screen.findByText("Not initialized")
    await user.click(screen.getByRole("button", { name: "Create full backup" }))
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Create full backup" }))
    await screen.findByText("New encrypted backup confirmed in snapshot inventory.")
    const post = calls.mock.calls.find(call => call[1]?.method === "POST")!
    expect(JSON.parse(String(post[1]?.body))).toEqual({
      action: "restic-system", name: "backup", root: "home",
    })
  })
  it("keeps the snapshot viewport stable and rejects stale scope reads", async () => {
    const user = userEvent.setup()
    const time = "2026-11-16T10:00:00.000Z"
    const home = { id: "a".repeat(64), time, paths: ["home"] }
    const prefix = { id: "b".repeat(64), time, paths: ["prefix"] }
    const all = { id: "c".repeat(64), time, paths: ["all"] }
    let finishPrefix!: (value: { snapshots: typeof prefix[] }) => void
    let finishAll!: (value: { snapshots: typeof all[] }) => void
    const prefixRead = new Promise<{ snapshots: typeof prefix[] }>(resolve => { finishPrefix = resolve })
    const allRead = new Promise<{ snapshots: typeof all[] }>(resolve => { finishAll = resolve })
    const calls = vi.fn(async (url: string, options?: RequestInit) => {
      expect(options?.method ?? "GET").toBe("GET")
      return { ok: true, json: async () => url.includes("scope=prefix") ? prefixRead :
        url.includes("scope=all") ? allRead :
        url.includes("scope=home") ? { snapshots: [home] } :
        { restic: { initialized: true, repositoryPresent: true, keyPresent: true } } }
    })
    vi.stubGlobal("fetch", calls)
    render(<FullTermuxBackups detected />)
    const homeLabel = "Actions for Termux snapshot " + home.id.slice(0, 12)
    await screen.findByRole("button", { name: homeLabel })
    const viewport = screen.getByRole("region", { name: "Termux snapshot inventory" })
    const select = screen.getByLabelText("Termux backup scope") as HTMLSelectElement
    const layout = viewport.className
    const width = select.className
    expect(viewport.getAttribute("aria-busy")).toBe("false")
    await user.selectOptions(select, "prefix")
    await waitFor(() => expect(calls.mock.calls.some(call => call[0].includes("scope=prefix"))).toBe(true))
    expect(screen.getByRole("region", { name: "Termux snapshot inventory" })).toBe(viewport)
    expect(viewport.className).toBe(layout)
    expect(select.className).toBe(width)
    expect(viewport.getAttribute("aria-busy")).toBe("true")
    expect(screen.queryByRole("button", { name: homeLabel })).toBeNull()
    expect(screen.getByRole("button", { name: "Create full backup" }).hasAttribute("disabled")).toBe(true)
    await user.selectOptions(select, "all")
    await waitFor(() => expect(calls.mock.calls.some(call => call[0].includes("scope=all"))).toBe(true))
    await act(async () => { finishAll({ snapshots: [all] }); await allRead })
    await screen.findByRole("button", { name: "Actions for Termux snapshot " + all.id.slice(0, 12) })
    await act(async () => { finishPrefix({ snapshots: [prefix] }); await prefixRead })
    expect(screen.queryByText(prefix.id.slice(0, 12))).toBeNull()
    expect(viewport.getAttribute("aria-busy")).toBe("false")
    expect(calls.mock.calls.every(call => (call[1]?.method ?? "GET") === "GET")).toBe(true)
  })

  it("keeps same-scope rows during refresh and deletes only a confirmed current snapshot", async () => {
    const user = userEvent.setup()
    const item = { id: "a".repeat(64), time: "2026-11-16T10:00:00.000Z", paths: ["home"] }
    let deleted = false
    let delayed = false
    let deliver!: (value: { snapshots: typeof item[] }) => void
    const pending = new Promise<{ snapshots: typeof item[] }>(resolve => { deliver = resolve })
    const calls = vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        expect(JSON.parse(String(options.body))).toEqual({ action: "restic-system", name: "forget", root: "home", path: item.id })
        deleted = true
        return { ok: true, json: async () => ({ result: { exit: 0 } }) }
      }
      return { ok: true, json: async () => url.includes("system-snapshots") ?
        delayed ? pending : { snapshots: deleted ? [] : [item] } :
        { restic: { initialized: true, repositoryPresent: true, keyPresent: true } } }
    })
    vi.stubGlobal("fetch", calls)
    const view = render(<FullTermuxBackups detected />)
    const label = "Actions for Termux snapshot " + item.id.slice(0, 12)
    await screen.findByRole("button", { name: label })
    delayed = true
    view.rerender(<FullTermuxBackups detected refreshToken={1} />)
    expect(screen.getByRole("button", { name: label }).hasAttribute("disabled")).toBe(true)
    expect(screen.getByRole("button", { name: "Verify repository" }).hasAttribute("disabled")).toBe(true)
    delayed = false
    await act(async () => { deliver({ snapshots: [item] }); await pending })
    await waitFor(() => expect(screen.getByRole("button", { name: label }).hasAttribute("disabled")).toBe(false))
    await user.click(screen.getByRole("button", { name: label }))
    await user.click(await screen.findByRole("menuitem", { name: "Delete snapshot" }))
    const dialog = await screen.findByRole("dialog", { name: "Delete snapshot" })
    expect(within(dialog).getByText(/last listed snapshot/)).toBeTruthy()
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }))
    expect(calls.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(0)
    await waitFor(() => expect(screen.getByRole("button", { name: label }).getAttribute("aria-expanded")).toBe("false"))
    await user.click(screen.getByRole("button", { name: label }))
    await user.click(await screen.findByRole("menuitem", { name: "Delete snapshot" }))
    await user.click(within(await screen.findByRole("dialog", { name: "Delete snapshot" })).getByRole("button", { name: "Delete snapshot" }))
    await screen.findByText("Snapshot removal confirmed in inventory.")
    expect(screen.queryByRole("button", { name: label })).toBeNull()
    expect(calls.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(1)
  })

  it("exposes copyable typed Local Agent contract without requiring login", async () => {
    const calls = vi.fn(async (url: string) => ({
      ok: url.includes("agent-capabilities"), json: async () => ({
        version: 1, loginRequired: false, transport: "local-http",
        actions: ["package-preview", "full-file", "restic-system"],
        path: "/api/v1/termux-admin", headers: {},
      }),
    }))
    vi.stubGlobal("fetch", calls)
    render(<AgentApiPanel />)
    await screen.findByText(/Registered actions/)
    expect(screen.getByText(/Local Agent host-command client request/)).toBeTruthy()
    expect(screen.getByText(/local-http/)).toBeTruthy()
  })

  it("uses the independent GitHub task transport after panel activation without advertising a direct HTTP bypass", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, json: async () => ({
        version: 1, loginRequired: true, transport: "local-http",
        actions: [], path: "/api/v1/termux-admin", headers: {},
      }),
    })))
    render(<AgentApiPanel />)
    await screen.findByText(/Direct HTTP commands require panel authentication/)
    expect(screen.getByText(/GitHub task transport/)).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Copy example" })).toBeNull()
    expect(screen.queryByText(/Registered actions/)).toBeNull()
  })
})
