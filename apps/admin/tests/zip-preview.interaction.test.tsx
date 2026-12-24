import { Buffer } from "node:buffer"
import { TextDecoder } from "node:util"
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { TermuxFileExplorer } from "@/app/termux/full-files"
import { readZipInventory, previewExport } from "@/app/termux/zip-inventory"

afterEach(() => vi.unstubAllGlobals())

type FixtureEntry = { name: string; expanded?: number; method?: number; flags?: number; mode?: number }
function zip(entries: FixtureEntry[]) {
  const local: Buffer[] = [], central: Buffer[] = []
  let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name)
    const data = entry.name.endsWith("/") ? Buffer.alloc(0) : Buffer.from([1, 2, 3])
    const flags = entry.flags ?? 0x800
    const expanded = entry.expanded ?? data.length
    const method = entry.method ?? 0
    const header = Buffer.alloc(30)
    header.writeUInt32LE(0x04034b50, 0)
    header.writeUInt16LE(20, 4)
    header.writeUInt16LE(flags, 6)
    header.writeUInt16LE(method, 8)
    // Deliberately arbitrary CRC/payload: metadata is not integrity validation.
    if (!(flags & 8)) {
      header.writeUInt32LE(data.length, 18)
      header.writeUInt32LE(expanded, 22)
    }
    header.writeUInt16LE(name.length, 26)
    const descriptor = Buffer.alloc(flags & 8 ? 16 : 0)
    if (descriptor.length) {
      descriptor.writeUInt32LE(0x08074b50, 0)
      descriptor.writeUInt32LE(data.length, 8)
      descriptor.writeUInt32LE(expanded, 12)
    }
    const index = Buffer.alloc(46)
    index.writeUInt32LE(0x02014b50, 0)
    index.writeUInt16LE(20, 4)
    index.writeUInt16LE(20, 6)
    index.writeUInt16LE(flags, 8)
    index.writeUInt16LE(method, 10)
    index.writeUInt32LE(data.length, 20)
    index.writeUInt32LE(expanded, 24)
    index.writeUInt16LE(name.length, 28)
    index.writeUInt32LE((entry.mode ?? 0) * 65536, 38)
    index.writeUInt32LE(offset, 42)
    local.push(header, name, data, descriptor)
    central.push(index, name)
    offset += header.length + name.length + data.length + descriptor.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(central.reduce((total, part) => total + part.length, 0), 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...local, ...central, end])
}

describe("bounded ZIP metadata", () => {
  it("lists generic files and directories without decoding or claiming integrity", () => {
    vi.stubGlobal("TextDecoder", TextDecoder)
    const data = zip([{ name: "docs/", mode: 0o040000 }, { name: "docs/żółć.txt" },
      { name: "raw.bin", method: 8, flags: 0x808, expanded: 1000000000 }])
    const result = readZipInventory(data)
    expect(result.entries).toEqual([
      { name: "docs/", directory: true, compressed: 0, expanded: 0 },
      { name: "docs/żółć.txt", directory: false, compressed: 3, expanded: 3 },
      { name: "raw.bin", directory: false, compressed: 3, expanded: 1000000000 },
    ])
    expect(result.declaredBytes).toBe(1000000003)
    expect(readZipInventory(zip([]))).toEqual({ entries: [], declaredBytes: 0 })
  })

  it("rejects malformed, unsupported and unsafe metadata", () => {
    vi.stubGlobal("TextDecoder", TextDecoder)
    for (const entries of [
      [{ name: "../escape" }], [{ name: "/absolute" }], [{ name: "C:/file" }],
      [{ name: "a" }, { name: "A" }], [{ name: "link", mode: 0o120000 }],
      [{ name: "secret", flags: 1 }], [{ name: "unsupported", method: 99 }],
      [{ name: "mismatch", expanded: 12 }], [{ name: "é.txt", flags: 0 }],
      Array.from({ length: 101 }, (_, i) => ({ name: i + ".txt" })),
    ]) expect(() => readZipInventory(zip(entries))).toThrow()
    const bad = zip([{ name: "a.txt" }])
    expect(() => readZipInventory(bad.subarray(0, bad.length - 1))).toThrow()
    const mismatched = Buffer.from(bad)
    mismatched[30] = 98
    expect(() => readZipInventory(mismatched)).toThrow()
    const zip64 = Buffer.from(bad)
    zip64.writeUInt32LE(0xffffffff, zip64.length - 6)
    expect(() => readZipInventory(zip64)).toThrow()
    const stream = zip([{ name: "a.txt", method: 8, flags: 0x808, expanded: 4 }])
    stream[30 + 5 + 3 + 8] = 4
    expect(() => readZipInventory(stream)).toThrow()
    expect(() => readZipInventory(new Uint8Array(2 * 1024 * 1024 + 1))).toThrow()
  })

  it("binds export identity and byte count before decoding", () => {
    const data = zip([{ name: "a.txt" }])
    const payload = { name: "archive.zip", bytes: data.length, base64: data.toString("base64") }
    expect(() => previewExport(payload, "other.zip", data.length)).toThrow()
    expect(() => previewExport(payload, "archive.zip", data.length + 1)).toThrow()
    expect(() => previewExport({ ...payload, base64: "!!!!" }, "archive.zip", data.length)).toThrow()
  })
})

function mountPreview(data: Buffer, response?: Promise<unknown>) {
  vi.stubGlobal("TextDecoder", TextDecoder)
  const posts: Record<string, unknown>[] = []
  const signals: AbortSignal[] = []
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      posts.push(JSON.parse(String(init.body)) as Record<string, unknown>)
      if (init.signal) signals.push(init.signal)
      return { ok: true, json: async () => response ?? { name: "archive.zip", bytes: data.length, base64: data.toString("base64") } }
    }
    return { ok: true, json: async () => url.includes("mode=file-roots")
      ? { roots: [{ id: "home", available: true }] }
      : { path: "", entries: [
        { name: "archive.zip", kind: "file", bytes: data.length },
        { name: "oversized.zip", kind: "file", bytes: 2 * 1024 * 1024 + 1 },
        { name: "linked.zip", kind: "link", bytes: data.length },
      ], truncated: false } }
  }))
  return { view: render(<TermuxFileExplorer />), posts, signals }
}

async function openPreview() {
  const user = userEvent.setup()
  await user.click(await screen.findByRole("button", { name: "Actions for archive.zip" }))
  await user.click(await screen.findByRole("menuitem", { name: "Preview ZIP" }))
  return { user, dialog: await screen.findByRole("dialog", { name: "ZIP preview" }) }
}

describe("File Manager ZIP preview", () => {
  it("uses only the existing read-only export operation on explicit user action", async () => {
    const f = mountPreview(zip([{ name: "notes.txt" }]))
    const user = userEvent.setup()
    await user.click(await screen.findByRole("button", { name: "Actions for oversized.zip" }))
    expect(screen.queryByRole("menuitem", { name: "Preview ZIP" })).toBeNull()
    await user.keyboard("{Escape}")
    expect(f.posts).toHaveLength(0)
    const opened = await openPreview()
    expect(await within(opened.dialog).findByText("notes.txt")).toBeTruthy()
    expect(within(opened.dialog).getByText(/CRC are not verified/)).toBeTruthy()
    expect(f.posts).toEqual([{ action: "full-file", name: "export", root: "home", path: "archive.zip" }])
    await opened.user.click(within(opened.dialog).getByRole("button", { name: "Close" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(f.posts).toHaveLength(1)
  })

  it("reports invalid archives without extracting or writing", async () => {
    const f = mountPreview(zip([{ name: "../bad" }]))
    const { dialog } = await openPreview()
    expect((await within(dialog).findByRole("alert")).textContent).toContain("Cannot preview this ZIP")
    expect(f.posts).toHaveLength(1)
    expect(f.posts[0]?.name).toBe("export")
  })

  it("aborts pending preview on refresh and discards late results", async () => {
    const data = zip([{ name: "late.txt" }])
    let finish!: (value: unknown) => void
    const pending = new Promise<unknown>(resolve => { finish = resolve })
    const f = mountPreview(data, pending)
    await openPreview()
    await waitFor(() => expect(f.posts).toHaveLength(1))
    f.view.rerender(<TermuxFileExplorer refreshToken={1} />)
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(f.signals[0]?.aborted).toBe(true)
    await act(async () => { finish({ name: "archive.zip", bytes: data.length, base64: data.toString("base64") }); await pending })
    expect(screen.queryByText("late.txt")).toBeNull()
  })
})
