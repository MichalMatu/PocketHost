import { decodeArchiveExportBytes } from "./archive-export-bytes"
import type { FileEntry } from "./file-copy"

const maxZipBytes = 2 * 1024 * 1024
const maxEntries = 100
type ZipEntry = { name: string; directory: boolean; compressed: number; expanded: number }
export type ZipInventory = { entries: ZipEntry[]; declaredBytes: number }
type ZipPayloadEntry = ZipEntry & { method: number; dataStart: number; crc: number }

export function canPreviewZip(entry: FileEntry) {
  return entry.kind === "file" && /\.zip$/i.test(entry.name) &&
    Number.isSafeInteger(entry.bytes) && entry.bytes >= 22 && entry.bytes <= maxZipBytes
}

function invalid(): never { throw new RangeError("Invalid or unsupported ZIP metadata") }

function readName(bytes: Uint8Array, utf8: boolean) {
  if (!utf8 && bytes.some(byte => byte > 127)) invalid()
  const name = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)
  const path = name.endsWith("/") ? name.slice(0, -1) : name
  const parts = path.split("/")
  if (!path || path.length > 1024 || parts.length > 32 ||
    parts.some(part => !part || part === "." || part === ".." || part.length > 255) ||
    path.includes("\\") || path.includes(":") ||
    Array.from(path).some(char => {
      const code = char.charCodeAt(0)
      return code < 32 || (code >= 127 && code <= 159) ||
        (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069)
    })) invalid()
  return name
}

/** Classic ZIP metadata only. Never inflate, extract, validate CRC or certify payload integrity. */
export function readZipPayloadIndex(bytes: Uint8Array, byteLimit = maxZipBytes): { entries: ZipPayloadEntry[]; declaredBytes: number } {
  if (!Number.isSafeInteger(byteLimit) || byteLimit < 22 || byteLimit > 9 * 1024 * 1024 ||
      bytes.length < 22 || bytes.length > byteLimit) invalid()
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u16 = (at: number) => view.getUint16(at, true)
  const u32 = (at: number) => view.getUint32(at, true)
  let end = -1
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 65557); at--) {
    if (u32(at) === 0x06054b50 && at + 22 + u16(at + 20) === bytes.length) { end = at; break }
  }
  if (end < 0 || u16(end + 4) !== 0 || u16(end + 6) !== 0 || u16(end + 8) !== u16(end + 10)) invalid()
  const count = u16(end + 10)
  const offset = u32(end + 16)
  if (count > maxEntries || offset + u32(end + 12) !== end) invalid()
  const entries: ZipPayloadEntry[] = []
  const names = new Set<string>()
  const ranges: { start: number; end: number }[] = []
  let declaredBytes = 0
  let cursor = offset
  for (let index = 0; index < count; index++) {
    if (cursor + 46 > end || u32(cursor) !== 0x02014b50) invalid()
    const flags = u16(cursor + 8), method = u16(cursor + 10)
    const compressed = u32(cursor + 20), expanded = u32(cursor + 24)
    const nameLength = u16(cursor + 28)
    const next = cursor + 46 + nameLength + u16(cursor + 30) + u16(cursor + 32)
    const mode = (u32(cursor + 38) >>> 16) & 0o170000
    const location = u32(cursor + 42)
    if (next > end || nameLength > 4096 || u16(cursor + 34) !== 0 ||
      (flags & ~0x080e) !== 0 || ![0, 8].includes(method) ||
      compressed === 0xffffffff || expanded === 0xffffffff ||
      (method === 0 && compressed !== expanded) ||
      ![0, 0o100000, 0o040000].includes(mode) ||
      location + 30 > offset || u32(location) !== 0x04034b50) invalid()
    const name = readName(bytes.subarray(cursor + 46, cursor + 46 + nameLength), Boolean(flags & 0x800))
    const directory = name.endsWith("/")
    if ((mode === 0o040000 && !directory) || (mode === 0o100000 && directory) ||
      (directory && expanded !== 0)) invalid()
    const key = name.replace(/\/$/, "").toLowerCase()
    if (names.has(key)) invalid()
    names.add(key)
    const localNameLength = u16(location + 26)
    const dataStart = location + 30 + localNameLength + u16(location + 28)
    let dataEnd = dataStart + compressed
    if (dataEnd > offset || localNameLength !== nameLength ||
      u16(location + 6) !== flags || u16(location + 8) !== method ||
      readName(bytes.subarray(location + 30, location + 30 + localNameLength), Boolean(flags & 0x800)) !== name) invalid()
    if (flags & 8) {
      // Classic streaming ZIPs may carry a data descriptor after compressed data.
      if (dataEnd + 12 > offset) invalid()
      if (u32(dataEnd) === 0x08074b50) dataEnd += 4
      if (dataEnd + 12 > offset || u32(dataEnd) !== u32(cursor + 16) ||
        u32(dataEnd + 4) !== compressed || u32(dataEnd + 8) !== expanded) invalid()
      dataEnd += 12
    } else if (u32(location + 14) !== u32(cursor + 16) ||
      u32(location + 18) !== compressed || u32(location + 22) !== expanded) invalid()
    if (ranges.some(range => location < range.end && dataEnd > range.start)) invalid()
    ranges.push({ start: location, end: dataEnd })
    entries.push({ name, directory, compressed, expanded, method, dataStart, crc: u32(cursor + 16) })
    declaredBytes += expanded
    cursor = next
  }
  if (cursor !== end) invalid()
  return { entries, declaredBytes }
}

export function readZipInventory(bytes: Uint8Array): ZipInventory {
  const { entries, declaredBytes } = readZipPayloadIndex(bytes)
  return { entries: entries.map(({ name, directory, compressed, expanded }) => ({ name, directory, compressed, expanded })), declaredBytes }
}

export function previewExport(value: unknown, name: string, expectedBytes: number) {
  if (!value || typeof value !== "object") invalid()
  const record = value as { name?: unknown; bytes?: unknown; base64?: unknown }
  if (record.name !== name || record.bytes !== expectedBytes ||
    !Number.isSafeInteger(expectedBytes) || expectedBytes < 22 || expectedBytes > maxZipBytes ||
    typeof record.base64 !== "string" || record.base64.length > Math.ceil(maxZipBytes / 3) * 4) invalid()
  return readZipInventory(decodeArchiveExportBytes(record.base64, expectedBytes, invalid))
}
