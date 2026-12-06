import { expect, it } from "vitest"
import { packSelectedZip } from "@/app/termux/zip-create"
import { readLocalNodeZip } from "@/lib/node-source-zip"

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
