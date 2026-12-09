import { canSelectCopy, maxCopyCount, type FileEntry } from "./file-copy"
import type { Listing } from "./file-transport"

const limit = 2 * 1024 * 1024
type Item = { name: string; bytes: number; path: string }
type Source = { name: string; data: Uint8Array }

function checkedName(name: string) {
  if (!name || name === "." || name === ".." || name.length > 255 ||
    /[/\\:\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(name) ||
    [...name].some(char => char.charCodeAt(0) < 32))
    throw new Error("Unsupported ZIP filename.")
  return new TextEncoder().encode(name)
}

function validateNames(names: string[]) {
  if (!names.length || names.length > maxCopyCount ||
    new Set(names.map(name => name.toLowerCase())).size !== names.length)
    throw new Error("Invalid ZIP selection.")
}

function checkLimit(entries: { name: string; bytes: number }[]) {
  const size = 22 + entries.reduce((sum, item) => sum + 76 + 2 * checkedName(item.name).length + item.bytes, 0)
  if (size > limit) throw new Error("ZIP exceeds 2 MiB including archive metadata. Select fewer files.")
  return size
}

export function crc32(data: Uint8Array) {
  let crc = 0xffffffff
  for (const byte of data) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

/** Classic stored ZIP, regular files only, no compression or host writes. */
export function packSelectedZip(files: Source[]) {
  validateNames(files.map(file => file.name))
  if (files.some(file => file.data.length > 1024 * 1024)) throw new Error("Maximum 1 MiB per file.")
  const out = new Uint8Array(checkLimit(files.map(file => ({ name: file.name, bytes: file.data.length }))))
  const view = new DataView(out.buffer)
  const u16 = (at: number, value: number) => view.setUint16(at, value, true)
  const u32 = (at: number, value: number) => view.setUint32(at, value, true)
  const central = []
  let offset = 0
  for (const file of files) {
    const name = checkedName(file.name), length = file.data.length, crc = crc32(file.data)
    central.push({ name, length, crc, offset })
    u32(offset, 0x04034b50); u16(offset + 4, 20); u16(offset + 6, 0x800)
    u16(offset + 12, 0x21)
    u32(offset + 14, crc); u32(offset + 18, length); u32(offset + 22, length)
    u16(offset + 26, name.length)
    out.set(name, offset + 30); out.set(file.data, offset + 30 + name.length)
    offset += 30 + name.length + length
  }
  const start = offset
  for (const item of central) {
    u32(offset, 0x02014b50); u16(offset + 4, 20); u16(offset + 6, 20); u16(offset + 8, 0x800)
    u16(offset + 14, 0x21)
    u32(offset + 16, item.crc); u32(offset + 20, item.length); u32(offset + 24, item.length)
    u16(offset + 28, item.name.length); u32(offset + 42, item.offset)
    out.set(item.name, offset + 46)
    offset += 46 + item.name.length
  }
  u32(offset, 0x06054b50); u16(offset + 8, files.length); u16(offset + 10, files.length)
  u32(offset + 12, offset - start); u32(offset + 16, start)
  return out
}

function plan(folder: string, entries: FileEntry[], names: string[]): Item[] {
  validateNames(names)
  const items = names.map(name => {
    const matches = entries.filter(entry => entry.name === name)
    const path = [folder, name].filter(Boolean).join("/")
    if (matches.length !== 1 || !canSelectCopy(matches[0]!) ||
      path.length > 1024 || path.split("/").length > 32 ||
      path.split("/").some(part => !part || part === "." || part === ".." || part.length > 255 || /[\\\0]/.test(part)))
      throw new Error("Selected file is no longer eligible for ZIP.")
    return { name, bytes: matches[0]!.bytes, path }
  })
  checkLimit(items)
  return items
}

function decodeExport(value: unknown, item: Item) {
  const record = value as { name?: unknown; bytes?: unknown; base64?: unknown } | null
  if (!record || record.name !== item.name || record.bytes !== item.bytes ||
    typeof record.base64 !== "string" || record.base64.length !== Math.ceil(item.bytes / 3) * 4)
    throw new Error("File export changed or could not be verified.")
  const binary = atob(record.base64)
  if (binary.length !== item.bytes || btoa(binary) !== record.base64)
    throw new Error("File export could not be verified.")
  return Uint8Array.from(binary, char => char.charCodeAt(0))
}

export async function createSelectedZip(folder: string, entries: FileEntry[], names: string[],
  job: { stopped: boolean }, browse: () => Promise<Listing>, read: (item: Item) => Promise<unknown>) {
  const items = plan(folder, entries, names)
  if (job.stopped) return null
  const listing = await browse()
  if (job.stopped) return null
  if (listing.path !== folder ||
    plan(folder, listing.entries, names).some((item, index) => item.bytes !== items[index]?.bytes))
    throw new Error("ZIP source listing changed.")
  const files: Source[] = []
  for (const item of items) {
    if (job.stopped) return null
    const value = await read(item)
    if (job.stopped) return null
    files.push({ name: item.name, data: decodeExport(value, item) })
  }
  return job.stopped ? null : packSelectedZip(files)
}

export function downloadZip(bytes: ReturnType<typeof packSelectedZip>) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }))
  try {
    const link = document.createElement("a")
    link.href = url; link.download = "selected-files.zip"; link.click()
  } finally { URL.revokeObjectURL(url) }
}
