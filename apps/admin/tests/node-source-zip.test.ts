import { compressedZip } from "./helpers/node-zip-fixture"
import { TextDecoder, TextEncoder } from "node:util"
import { ReadableStream, DecompressionStream } from "node:stream/web"
import { afterEach, expect, it, vi } from "vitest"
import { packSelectedZip } from "@/app/termux/zip-create"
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

it("preserves larger selected Node ZIP bytes without skipping unrecognized root files", async () => {
  vi.stubGlobal("TextDecoder", TextDecoder)
  vi.stubGlobal("ReadableStream", ReadableStream)
  vi.stubGlobal("DecompressionStream", DecompressionStream)
  const entry = "//" + "e".repeat(121032)
  const client = "//" + "c".repeat(129162)
  const encoder = new TextEncoder()
  const selected = [
    ...files.slice(0, 2),
    { name: "server.mjs", data: encoder.encode(entry) },
    { name: "public/client.js", data: encoder.encode(client) },
  ]
  const parsed = await readLocalNodeZip(compressedZip(selected))
  expect(parsed.source).toBe(entry)
  expect(parsed.extraFiles).toEqual({ "public/client.js": client })
  await expect(readLocalNodeZip(compressedZip([
    ...selected, { name: ".gitignore", data: encoder.encode("node_modules/") },
  ]))).rejects.toThrow("Unsupported, duplicated or empty local Node project file.")
})

it("admits a valid larger lock through the same bounded folder and ZIP envelope", async () => {
  const padded = { ...lock, description: "x".repeat(340 * 1024) }
  const entries = [...files.filter(file => file.name !== "package-lock.json"),
    { name: "package-lock.json", data: new TextEncoder().encode(JSON.stringify(padded)) }]
  const result = await readLocalNodeZip(zip(entries))
  expect(JSON.parse(result.lockfile)).toEqual(padded)
  expect(result.source).toBe("console.log('zip fixture')")
})

it("reviews a larger stored archive with the same compact folder contract", async () => {
  const { readLocalNodeArtifactZip } = await import("@/app/projects/node-source-zip")
  const items = [...files, ...Array.from({ length: 60 }, (_, n) => ({
    name: "src/file-" + n + ".js", data: new TextEncoder().encode("/*" + "x".repeat(24 * 1024) + "*/"),
  }))]
  const review = await readLocalNodeArtifactZip(compressedZip(items, undefined, true))
  expect(review.files).toHaveLength(63)
  expect(review.bytes).toBeGreaterThan(1100 * 1024)
  await expect(readLocalNodeZip(compressedZip(items, undefined, true))).rejects.toThrow()
  await expect(readLocalNodeArtifactZip(compressedZip(items, undefined, true, true))).rejects.toThrow(/integrity mismatch/)
})

it("review compact alternate direct root from both root and wrapped ZIP, without editor fallback for invalid commands", async () => {
  const { readLocalNodeArtifactZip } = await import("@/app/projects/node-source-zip")
  const { NodeDirectArtifactRequired } = await import("@/lib/node-source-import")
  const encoder = new TextEncoder()
  const items = [
    { name: "package.json", data: encoder.encode(JSON.stringify({ ...manifest, scripts: { start: "node server.cjs" } })) },
    files[1]!,
    { name: "server.cjs", data: encoder.encode("console.log('direct ZIP fixture')") },
  ]
  await expect(readLocalNodeZip(zip(items))).rejects.toBeInstanceOf(NodeDirectArtifactRequired)
  for (const wrapped of [false, true]) {
    const selected = wrapped ? items.map(item => ({ ...item, name: "project/" + item.name })) : items
    const reviewed = await readLocalNodeArtifactZip(wrapped ? compressedZip(selected, undefined, true) : zip(selected))
    expect(reviewed.files.map(file => file.relative)).toEqual(["package-lock.json", "package.json", "server.cjs"])
  }
  await expect(readLocalNodeArtifactZip(zip([...items.slice(0, 2), { name: "wrong.js", data: encoder.encode("wrong") }]))).rejects.toThrow(/Unsupported|reviewed root/)
  const invalid = [{ name: "package.json", data: encoder.encode(JSON.stringify({ ...manifest, scripts: { start: "node --inspect server.cjs" } })) }, ...items.slice(1)]
  await expect(readLocalNodeArtifactZip(zip(invalid))).rejects.toThrow(/direct root/)
  await expect(readLocalNodeArtifactZip(compressedZip(items, undefined, true, true))).rejects.toThrow(/integrity mismatch/)
})
