import { TextDecoder, TextEncoder } from "node:util"
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { TermuxFileExplorer } from "@/app/termux/full-files"
import { createSelectedZip, packSelectedZip } from "@/app/termux/zip-create"
import { readZipInventory } from "@/app/termux/zip-inventory"

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })
const entries = [
  { name: "a.txt", kind: "file" as const, bytes: 9 },
  { name: "ż.txt", kind: "file" as const, bytes: 0 },
]
function globals() { vi.stubGlobal("TextEncoder", TextEncoder); vi.stubGlobal("TextDecoder", TextDecoder) }
const first = { name: "a.txt", bytes: 9, base64: "MTIzNDU2Nzg5" }
const second = { name: "ż.txt", bytes: 0, base64: "" }

describe("stored selected ZIP", () => {
  it("writes known CRC, exact payload, central offset and readable UTF-8 inventory", () => {
    globals()
    const bytes = packSelectedZip([{ name: "a.txt", data: new TextEncoder().encode("123456789") },
      { name: "ż.txt", data: new Uint8Array() }])
    const view = new DataView(bytes.buffer)
    const u32 = (offset: number) => view.getUint32(offset, true)
    expect(u32(0)).toBe(0x04034b50)
    expect(u32(14)).toBe(0xcbf43926)
    expect(Array.from(bytes.subarray(35, 44))).toEqual([49, 50, 51, 52, 53, 54, 55, 56, 57])
    const end = bytes.length - 22, central = u32(end + 16)
    expect(u32(end)).toBe(0x06054b50)
    expect(central).toBe(80)
    expect(u32(central)).toBe(0x02014b50)
    expect(u32(central + 16)).toBe(0xcbf43926)
    expect(u32(central + 42)).toBe(0)
    expect(readZipInventory(bytes).entries.map(item => [item.name, item.expanded])).toEqual([["a.txt", 9], ["ż.txt", 0]])
  })

  it("rejects unsafe names, case collisions, oversize and source changes before reading", async () => {
    globals()
    for (const name of ["../a", "C:a", "a\\b", ".", "a\nb"])
      expect(() => packSelectedZip([{ name, data: new Uint8Array() }])).toThrow()
    for (const code of [...Array.from({ length: 32 }, (_, i) => i), ...Array.from({ length: 33 }, (_, i) => i + 127)])
      expect(() => packSelectedZip([{ name: "a" + String.fromCharCode(code), data: new Uint8Array() }])).toThrow(/Unsupported ZIP filename/)
    expect(() => packSelectedZip(["a", "A"].map(name => ({ name, data: new Uint8Array() })))).toThrow()
    expect(() => packSelectedZip(["a", "b"].map(name => ({ name, data: new Uint8Array(1024 * 1024) })))).toThrow()
    const read = vi.fn()
    await expect(createSelectedZip("", entries, ["a.txt"], { stopped: false },
      async () => ({ path: "", entries: [{ ...entries[0]!, bytes: 1 }], truncated: false }), read)).rejects.toThrow()
    expect(read).not.toHaveBeenCalled()
  })

  it("rejects an incorrect export and cancels before further reads", async () => {
    globals()
    const browse = async () => ({ path: "", entries, truncated: false })
    await expect(createSelectedZip("", entries, ["a.txt"], { stopped: false }, browse,
      async () => ({ ...first, name: "other.txt" }))).rejects.toThrow()
    const job = { stopped: false }
    const read = vi.fn(async () => { job.stopped = true; return first })
    expect(await createSelectedZip("", entries, ["a.txt", "ż.txt"], job, browse, read)).toBeNull()
    expect(read).toHaveBeenCalledTimes(1)
  })
})

function mount(hold?: Promise<unknown>) {
  globals()
  const posts: Record<string, unknown>[] = []
  const create = vi.fn(() => "blob:zip"), revoke = vi.fn()
  vi.stubGlobal("URL", class extends URL { static createObjectURL = create; static revokeObjectURL = revoke })
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {})
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      const post = JSON.parse(String(init.body)) as Record<string, unknown>
      posts.push(post)
      return { ok: true, json: async () => posts.length === 1 ? hold ?? first : second }
    }
    const params = new URL(url, "http://localhost").searchParams
    return { ok: true, json: async () => params.get("mode") === "file-roots"
      ? { roots: [{ id: "home", available: true }] }
      : { path: params.get("path") ?? "", entries: params.get("root") === "home" ? entries : [], truncated: false } }
  }))
  return { view: render(<TermuxFileExplorer />), posts, create, revoke, click }
}

async function start() {
  const user = userEvent.setup()
  await user.click(await screen.findByRole("button", { name: "Select a.txt for copy or ZIP" }))
  await user.click(screen.getByRole("button", { name: "Select ż.txt for copy or ZIP" }))
  await user.click(screen.getByRole("button", { name: "Download ZIP" }))
  return user
}

describe("File Manager ZIP download", () => {
  it("uses only explicit read-only exports and requests one browser download", async () => {
    const f = mount()
    await start()
    await screen.findByText("ZIP download requested for 2 files.")
    expect(f.posts).toEqual([
      { action: "full-file", name: "export", root: "home", path: "a.txt" },
      { action: "full-file", name: "export", root: "home", path: "ż.txt" },
    ])
    expect(f.create).toHaveBeenCalledTimes(1)
    expect(f.click).toHaveBeenCalledTimes(1)
    expect(f.revoke).toHaveBeenCalledWith("blob:zip")
  })

  it("stops a late export on refresh without downloading or reading more", async () => {
    let finish!: (value: unknown) => void
    const pending = new Promise<unknown>(resolve => { finish = resolve })
    const f = mount(pending)
    await start()
    await waitFor(() => expect(f.posts).toHaveLength(1))
    f.view.rerender(<TermuxFileExplorer refreshToken={1} />)
    await act(async () => { finish(first); await pending })
    await screen.findByText("ZIP creation stopped. No archive downloaded.")
    expect(f.posts).toHaveLength(1)
    expect(f.click).not.toHaveBeenCalled()
  })
})
