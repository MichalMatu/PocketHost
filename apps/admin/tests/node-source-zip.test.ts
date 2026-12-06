import { Buffer } from "node:buffer"
import { deflateRawSync } from "node:zlib"
import { TextDecoder, TextEncoder } from "node:util"
import { ReadableStream, DecompressionStream } from "node:stream/web"
import { afterEach, expect, it, vi } from "vitest"
import { crc32, packSelectedZip } from "@/app/termux/zip-create"
import { readLocalNodeZip } from "@/app/projects/node-source-zip"

afterEach(() => vi.unstubAllGlobals())

const manifest = { name: "zip-node", version: "1.0.0", scripts: { start: "node server.mjs" } }
const lock = { name: "zip-node", version: "1.0.0", lockfileVersion: 3, packages: { "": { name: "zip-node", version: "1.0.0" } } }
const files = [
  { name: "package.json", data: new TextEncoder().encode(JSON.stringify(manifest)) },
  { name: "package-lock.json", data: new TextEncoder().encode(JSON.stringify(lock)) },
  { name: "server.mjs", data: new TextEncoder().encode("console.log('zip fixture')") },
]
function zip(items = files) {
  return new File([packSelectedZip(items)], "project.zip", { type: "application/zip" })
}

it("loads a stored Node ZIP through the local folder contract", async () => {
  const result = await readLocalNodeZip(zip())
  expect(JSON.parse(result.manifest)).toEqual(manifest)
  expect(JSON.parse(result.lockfile)).toEqual(lock)
  expect(result.source).toBe("console.log('zip fixture')")
  expect(result.extraFiles).toEqual({})
})

it("rejects missing root files, unsupported files and payload CRC mismatches", async () => {
  await expect(readLocalNodeZip(zip(files.slice(0, 2)))).rejects.toThrow()
  await expect(readLocalNodeZip(zip([...files, { name: ".env", data: new TextEncoder().encode("fixture") }]))).rejects.toThrow(/Unsupported/)
  const damaged = packSelectedZip(files)
  damaged[30 + files[0]!.name.length] ^= 1
  await expect(readLocalNodeZip(new File([damaged], "project.zip"))).rejects.toThrow(/integrity mismatch/)
})

function compressedZip(items: typeof files, declaredSize?: number) {
  const local: Buffer[] = [], central: Buffer[] = []
  let offset = 0
  for (const item of items) {
    const name = Buffer.from(item.name), compressed = deflateRawSync(item.data)
    const expanded = declaredSize ?? item.data.length
    const crc = crc32(item.data)
    const header = Buffer.alloc(30), index = Buffer.alloc(46)
    header.writeUInt32LE(0x04034b50, 0)
    header.writeUInt16LE(20, 4)
    header.writeUInt16LE(0x800, 6)
    header.writeUInt16LE(8, 8)
    header.writeUInt32LE(crc, 14)
    header.writeUInt32LE(compressed.length, 18)
    header.writeUInt32LE(expanded, 22)
    header.writeUInt16LE(name.length, 26)
    index.writeUInt32LE(0x02014b50, 0)
    index.writeUInt16LE(20, 4)
    index.writeUInt16LE(20, 6)
    index.writeUInt16LE(0x800, 8)
    index.writeUInt16LE(8, 10)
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
  return new File([Buffer.concat([...local, ...central, end])], "compressed.zip")
}

it("reads compressed ZIP with one project directory and preserves nested source", async () => {
  vi.stubGlobal("TextDecoder", TextDecoder)
  vi.stubGlobal("ReadableStream", ReadableStream)
  vi.stubGlobal("DecompressionStream", DecompressionStream)
  const nested = [...files.map(item => ({ ...item, name: "project/" + item.name })),
    { name: "project/src/helper.js", data: new TextEncoder().encode("export const ready = true") }]
  const result = await readLocalNodeZip(compressedZip(nested))
  expect(result.source).toBe("console.log('zip fixture')")
  expect(result.extraFiles).toEqual({ "src/helper.js": "export const ready = true" })
  await expect(readLocalNodeZip(compressedZip(files, 1))).rejects.toThrow(/declared size/)
  await expect(readLocalNodeZip(compressedZip([...files, {
    name: "../outside.js", data: new TextEncoder().encode("fixture"),
  }]))).rejects.toThrow(/ZIP metadata/)
})
