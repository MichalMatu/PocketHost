import { Buffer } from "node:buffer"
import { deflateRawSync } from "node:zlib"
import { crc32 } from "@/app/termux/zip-create"

export function compressedZip(items: { name: string; data: Uint8Array }[], declaredSize?: number, stored = false, corrupt = false) {
  const local: Buffer[] = [], central: Buffer[] = []
  let offset = 0
  for (const item of items) {
    const name = Buffer.from(item.name), compressed = stored ? Buffer.from(item.data) : deflateRawSync(item.data)
    const expanded = declaredSize ?? item.data.length
    const crc = crc32(item.data)
    const header = Buffer.alloc(30), index = Buffer.alloc(46)
    header.writeUInt32LE(0x04034b50, 0)
    header.writeUInt16LE(20, 4)
    header.writeUInt16LE(0x800, 6)
    header.writeUInt16LE(stored ? 0 : 8, 8)
    header.writeUInt32LE(crc, 14)
    header.writeUInt32LE(compressed.length, 18)
    header.writeUInt32LE(expanded, 22)
    header.writeUInt16LE(name.length, 26)
    index.writeUInt32LE(0x02014b50, 0)
    index.writeUInt16LE(20, 4)
    index.writeUInt16LE(20, 6)
    index.writeUInt16LE(0x800, 8)
    index.writeUInt16LE(stored ? 0 : 8, 10)
    index.writeUInt32LE(crc, 16)
    index.writeUInt32LE(compressed.length, 20)
    index.writeUInt32LE(expanded, 24)
    index.writeUInt16LE(name.length, 28)
    index.writeUInt32LE(offset, 42)
    local.push(header, name, compressed)
    central.push(index, name)
    offset += header.length + name.length + compressed.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(items.length, 8)
  end.writeUInt16LE(items.length, 10)
  end.writeUInt32LE(central.reduce((total, part) => total + part.length, 0), 12)
  end.writeUInt32LE(offset, 16)
  const result = Buffer.concat([...local, ...central, end])
  if (corrupt) result[30 + Buffer.byteLength(items[0]!.name)] ^= 1
  return new File([result], stored ? "stored.zip" : "compressed.zip")
}
