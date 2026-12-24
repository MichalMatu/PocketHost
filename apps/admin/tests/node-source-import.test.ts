import { expect, it } from "vitest"
import { readLocalNodeFiles } from "@/lib/node-source-import"

const pkg = { name: "local-node", version: "1.0.0", scripts: { start: "node server.mjs" } }
const lock = {
  name: "local-node", version: "1.0.0", lockfileVersion: 3,
  packages: { "": { name: "local-node", version: "1.0.0" } },
}
function fixture(
  manifest: unknown = pkg,
  lockfile: unknown = lock,
  source = "console.log('local source')",
): File[] {
  return [
    new File([JSON.stringify(manifest)], "package.json"),
    new File([JSON.stringify(lockfile)], "package-lock.json"),
    new File([source], "server.mjs"),
  ]
}

it("loads three root Node files without writing or running anything", async () => {
  const imported = await readLocalNodeFiles(fixture())
  expect(JSON.parse(imported.manifest)).toEqual(pkg)
  expect(JSON.parse(imported.lockfile)).toEqual(lock)
  expect(imported.source).toBe("console.log('local source')")
})

it("rejects missing, duplicate and additional files", async () => {
  const files = fixture()
  await expect(readLocalNodeFiles(files.slice(0, 2))).rejects.toThrow(/exactly/)
  await expect(readLocalNodeFiles([files[0], files[0], files[2]])).rejects.toThrow(/duplicates/)
  await expect(readLocalNodeFiles([files[0], files[1], new File(["x"], "server.js")]))
    .rejects.toThrow(/three root/)
})

it("rejects empty and oversized source before reading files", async () => {
  const files = fixture()
  await expect(readLocalNodeFiles([files[0], files[1], new File([""], "server.mjs")]))
    .rejects.toThrow(/Empty or oversized/)
  await expect(readLocalNodeFiles([files[0], files[1], new File(["é".repeat(65537)], "server.mjs")]))
    .rejects.toThrow(/Empty or oversized/)
  await expect(readLocalNodeFiles([
    new File(["{".repeat(600_000)], "package.json"),
    new File(["{".repeat(600_000)], "package-lock.json"),
    files[2],
  ])).rejects.toThrow(/1100 KiB/)
})

it("rejects invalid manifest, mismatched lock and unsupported entrypoint", async () => {
  await expect(readLocalNodeFiles([
    new File(["{"], "package.json"), ...fixture().slice(1),
  ])).rejects.toThrow(/Invalid package/)
  await expect(readLocalNodeFiles(fixture(pkg, { ...lock, version: "2.0.0" })))
    .rejects.toThrow(/must match/)
  await expect(readLocalNodeFiles(fixture({ ...pkg, scripts: { start: "npm start" } })))
    .rejects.toThrow(/must be node server.mjs/)
})


function folderFile(contents: string | Uint8Array, path: string): File {
  const file = new File([contents], path.split("/").at(-1)!)
  Object.defineProperty(file, "webkitRelativePath", { value: "my-project/" + path })
  return file
}
it("imports a bounded local multi-file frontend folder with binary assets", async () => {
  const files = [
    folderFile(JSON.stringify(pkg), "package.json"),
    folderFile(JSON.stringify(lock), "package-lock.json"),
    folderFile("console.log('local')", "server.mjs"),
    folderFile("<html>ok</html>", "index.html"),
    folderFile("export const ready = true", "src/main.ts"),
    folderFile(Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2WcAAAAASUVORK5CYII="), c => c.charCodeAt(0)), "public/logo.png"),
  ]
  const { readLocalNodeFolder } = await import("@/lib/node-source-import")
  const parsed = await readLocalNodeFolder(files)
  expect(parsed.extraFiles["index.html"]).toContain("ok")
  expect(parsed.extraFiles["src/main.ts"]).toContain("ready")
  expect(parsed.assetFiles["public/logo.png"]).toBe("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2WcAAAAASUVORK5CYII=")
  expect(JSON.parse(parsed.manifest)).toEqual(pkg)
})
it("rejects traversal, unsupported files and mixed roots before reading local folder", async () => {
  const { readLocalNodeFolder } = await import("@/lib/node-source-import")
  const files = [
    folderFile(JSON.stringify(pkg), "package.json"),
    folderFile(JSON.stringify(lock), "package-lock.json"),
    folderFile("console.log(1)", "server.mjs"),
  ]
  await expect(readLocalNodeFolder([
    ...files, folderFile("secrets", "src/.env"),
  ])).rejects.toThrow(/Unsupported/)
  await expect(readLocalNodeFolder([
    ...files, folderFile("exec", "src/../oops.js"),
  ])).rejects.toThrow(/Unsupported/)
  await expect(readLocalNodeFolder([
    ...files, folderFile("unknown", "public/virus.exe"),
  ])).rejects.toThrow(/Unsupported/)
  const second = new File(["<html>x</html>"], "index.html")
  Object.defineProperty(second, "webkitRelativePath", {
    value: "other-root/index.html",
  })
  await expect(readLocalNodeFolder([...files, second])).rejects.toThrow(/one local Node project/)
  const bad = folderFile("not real png!", "public/logo.png")
  await expect(readLocalNodeFolder([...files, bad])).rejects.toThrow(/does not match/)
})

it("rejects invalid UTF-8 in the local entrypoint and imported frontend source", async () => {
  const { readLocalNodeFolder } = await import("@/lib/node-source-import")
  const invalid = Uint8Array.from([0xff, 0xfe, 0x00])
  await expect(readLocalNodeFiles([
    new File([JSON.stringify(pkg)], "package.json"),
    new File([JSON.stringify(lock)], "package-lock.json"),
    new File([invalid], "server.mjs"),
  ])).rejects.toThrow(/UTF-8/)
  await expect(readLocalNodeFolder([
    folderFile(JSON.stringify(pkg), "package.json"),
    folderFile(JSON.stringify(lock), "package-lock.json"),
    folderFile("console.log(1)", "server.mjs"),
    folderFile(invalid, "src/main.ts"),
  ])).rejects.toThrow(/UTF-8/)
})

it("reads larger selected Node source and enforces the combined local budget", async () => {
  const { readLocalNodeFolder } = await import("@/lib/node-source-import")
  const source = "//" + "e".repeat(121032)
  const client = "//" + "c".repeat(129162)
  const root = [
    folderFile(JSON.stringify(pkg), "package.json"),
    folderFile(JSON.stringify(lock), "package-lock.json"),
  ]
  const files = [...root, folderFile(source, "server.mjs"), folderFile(client, "public/client.js")]
  const parsed = await readLocalNodeFolder(files)
  expect(parsed.source).toBe(source)
  expect(parsed.extraFiles).toEqual({ "public/client.js": client })
  const maxEntry = folderFile("e".repeat(128 * 1024), "server.mjs")
  const first = folderFile("c".repeat(128 * 1024), "public/client.js")
  const second = folderFile("x".repeat(64 * 1024 - "public/client.js".length - "public/extra.js".length), "public/extra.js")
  const atLimit = await readLocalNodeFolder([...root, maxEntry, first, second])
  expect(atLimit.source).toHaveLength(128 * 1024)
  expect(atLimit.extraFiles["public/client.js"]).toHaveLength(first.size)
  expect(atLimit.extraFiles["public/extra.js"]).toHaveLength(second.size)
  expect(first.size + second.size + "public/client.js".length + "public/extra.js".length).toBe(192 * 1024)
  const over = folderFile("x".repeat(second.size + 1), "public/extra.js")
  await expect(readLocalNodeFolder([...root, maxEntry, first, over])).rejects.toThrow(/budget/)
})

it("admits a valid source envelope beyond the former local text limit without executing it", async () => {
  const paddedLock = { ...lock, description: "x".repeat(340 * 1024) }
  const input = fixture(pkg, paddedLock)
  const root = await readLocalNodeFiles(input)
  expect(JSON.parse(root.lockfile)).toEqual(paddedLock)
  const { readLocalNodeFolder } = await import("@/lib/node-source-import")
  const folder = await readLocalNodeFolder([
    folderFile(JSON.stringify(pkg), "package.json"),
    folderFile(JSON.stringify(paddedLock), "package-lock.json"),
    folderFile(root.source, "server.mjs"),
  ])
  expect(folder.lockfile).toBe(root.lockfile)
  expect(folder.source).toBe(root.source)
  const binary = new Uint8Array(128 * 1024)
  binary.set([137,80,78,71,13,10,26,10])
  const tooLarge = { ...lock, description: "x".repeat(500 * 1024) }
  await expect(readLocalNodeFolder([
    folderFile(JSON.stringify(pkg), "package.json"),
    folderFile(JSON.stringify(tooLarge), "package-lock.json"),
    folderFile(root.source, "server.mjs"),
    ...[1,2,3,4].map(n => folderFile(binary, "public/fixture-" + n + ".png")),
  ])).rejects.toThrow(/1100 KiB envelope/)
})

it("reviews a bounded larger local folder in a raw frame without normalizing its bytes", async () => {
  const { readLocalNodeArtifactFolder, NODE_LOCAL_ARTIFACT_MEDIA } = await import("@/lib/node-source-import")
  const input = [
    folderFile(JSON.stringify(pkg, null, 2), "package.json"),
    folderFile(JSON.stringify(lock, null, 2), "package-lock.json"),
    folderFile("console.log('raw fixture')", "server.mjs"),
    ...Array.from({ length: 60 }, (_, n) => folderFile("/*" + "x".repeat(24 * 1024) + "*/", "src/file-" + n + ".js")),
  ]
  const review = await readLocalNodeArtifactFolder(input)
  expect(review.files).toHaveLength(63)
  expect(review.bytes).toBeGreaterThan(1100 * 1024)
  expect(review.frame.type).toBe(NODE_LOCAL_ARTIFACT_MEDIA)
  const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = reject
    reader.readAsArrayBuffer(review.frame)
  })
  const length = new DataView(bytes).getUint32(0)
  const manifest = JSON.parse(new TextDecoder().decode(bytes.slice(4, 4 + length)))
  expect(manifest).toEqual(review.files)
  expect(bytes.byteLength).toBe(4 + length + review.bytes)
  let offset = 4 + length
  for (const entry of review.files) {
    if (entry.relative === "package.json")
      expect(new TextDecoder().decode(bytes.slice(offset, offset + entry.bytes))).toBe(JSON.stringify(pkg, null, 2))
    offset += entry.bytes
  }
  await expect(readLocalNodeArtifactFolder([...input, folderFile("x", "src/FILE-0.js")])).rejects.toThrow(/Conflicting/)
  await expect(readLocalNodeArtifactFolder([...input, folderFile("x", "src/new.js"), folderFile("x", "src/new2.js")])).rejects.toThrow(/64/)
  await expect(readLocalNodeArtifactFolder([...input.slice(0, 3), folderFile("x", "src/../other.js")])).rejects.toThrow(/Unsupported/)
})

it("uses the reviewed direct root for a compact folder, without broadening the legacy editor", async () => {
  const { readLocalNodeFolder, readLocalNodeArtifactFolder, NodeDirectArtifactRequired, needsLocalNodeArtifact } = await import("@/lib/node-source-import")
  expect(needsLocalNodeArtifact(new NodeDirectArtifactRequired())).toBe(true)
  expect(needsLocalNodeArtifact(new Error("Local Node files exceed 1100 KiB."))).toBe(true)
  expect(needsLocalNodeArtifact(new Error("Unsupported, duplicated or empty local Node project file."))).toBe(false)
  const alternate = { ...pkg, scripts: { start: "node server.js" } }
  const input = [
    folderFile(JSON.stringify(alternate), "package.json"),
    folderFile(JSON.stringify(lock), "package-lock.json"),
    folderFile("console.log('direct fixture')", "server.js"),
  ]
  await expect(readLocalNodeFolder(input)).rejects.toBeInstanceOf(NodeDirectArtifactRequired)
  const review = await readLocalNodeArtifactFolder(input)
  expect(review.files.map(file => file.relative)).toEqual(["package-lock.json", "package.json", "server.js"])
  const frame = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = reject
    reader.readAsArrayBuffer(review.frame)
  })
  const header = new DataView(frame).getUint32(0)
  expect(new TextDecoder().decode(frame.slice(4 + header))).toContain("console.log('direct fixture')")
  await expect(readLocalNodeArtifactFolder([...input.slice(0, 2), folderFile("wrong", "server.mjs")])).rejects.toThrow()
  await expect(readLocalNodeArtifactFolder([...input, folderFile("unreviewed", "unrelated.cjs")])).rejects.toThrow(/Unsupported/)
  for (const start of ["node --inspect server.js", "node ../server.js", "node server.js; echo not-approved"]) {
    const bad = [folderFile(JSON.stringify({ ...alternate, scripts: { start } }), "package.json"), ...input.slice(1)]
    await expect(readLocalNodeArtifactFolder(bad)).rejects.toThrow(/direct root/)
  }
})
