import { readZipPayloadIndex } from "@/app/termux/zip-inventory"
import { crc32 } from "@/app/termux/zip-create"
import { readLocalNodeFolder, readLocalNodeArtifactFolder, NODE_LOCAL_ARTIFACT_TOTAL, NODE_LOCAL_ARTIFACT_FILES, type LocalNodeFolder, type LocalNodeArtifact } from "@/lib/node-source-import"
import { NODE_SOURCE_ENVELOPE_BYTES } from "../../../../../src/shared/node-source-capacity.ts"

const maxArchive = 2 * 1024 * 1024
const maxExpanded = NODE_SOURCE_ENVELOPE_BYTES
// The folder validator attests the exact direct entrypoint from the bounded manifest.
const required = ["package.json", "package-lock.json"]

function readBytes(file: File): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = reader.onabort = () => reject(new Error("Could not read Node ZIP."))
    reader.onload = () => {
      if (!(reader.result instanceof ArrayBuffer)) reject(new Error("Could not read Node ZIP."))
      else resolve(new Uint8Array(reader.result))
    }
    reader.readAsArrayBuffer(file)
  })
}

async function unpack(input: Uint8Array<ArrayBuffer>, method: number, size: number) {
  if (method === 0) return input
  if (typeof DecompressionStream !== "function")
    throw new Error("Compressed ZIP is unsupported by this browser. Use a stored ZIP or a folder.")
  const output = new Uint8Array(size)
  let written = 0
  let decoder: DecompressionStream
  try { decoder = new DecompressionStream("deflate-raw") }
  catch { throw new Error("Compressed ZIP is unsupported by this browser. Use a stored ZIP or a folder.") }
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) { controller.enqueue(input); controller.close() },
  }).pipeThrough(decoder)
  const reader = stream.getReader()
  try {
    for (;;) {
      const item = await reader.read()
      if (item.done) break
      if (written + item.value.length > size) throw new Error("ZIP expanded beyond declared size.")
      output.set(item.value, written)
      written += item.value.length
    }
    if (written !== size) throw new Error("ZIP expanded size mismatch.")
    return output
  } finally { await reader.cancel() }
}

/** Read one bounded classic ZIP into the existing local folder validator; no host writes. */
async function extractLocalNodeZip(file: File, artifact: boolean): Promise<File[]> {
  const byteLimit = artifact ? 9 * 1024 * 1024 : maxArchive
  if (!/\.zip$/i.test(file.name) || file.size < 22 || file.size > byteLimit)
    throw new Error(artifact ? "Choose a Node ZIP archive up to 9 MiB." : "Choose a Node ZIP archive up to 2 MiB.")
  const bytes = await readBytes(file)
  const { entries, declaredBytes } = readZipPayloadIndex(bytes, byteLimit)
  const selected = entries.filter(entry => !entry.directory)
  if (declaredBytes > (artifact ? NODE_LOCAL_ARTIFACT_TOTAL : maxExpanded) ||
      selected.length < 3 || selected.length > (artifact ? NODE_LOCAL_ARTIFACT_FILES : 47) ||
      selected.some(entry => entry.expanded < 1 || entry.expanded > NODE_SOURCE_ENVELOPE_BYTES))
    throw new Error("Node ZIP files exceed source budgets.")
  const names = new Set(selected.map(entry => entry.name))
  const root = required.every(name => names.has(name)) ? "" : selected[0]!.name.split("/")[0]!
  if (root && (!/^[A-Za-z0-9_-]{1,60}$/.test(root) ||
      !selected.every(entry => entry.name.startsWith(root + "/")) ||
      !required.every(name => names.has(root + "/" + name))))
    throw new Error("ZIP must contain one Node project with package.json and package-lock.json.")
  for (const entry of selected) {
    const parts = entry.name.split("/")
    if (parts.slice(0, -1).some((_, index) => names.has(parts.slice(0, index + 1).join("/"))))
      throw new Error("Conflicting ZIP file paths.")
  }
  const localFiles: File[] = []
  for (const entry of selected) {
    const data = await unpack(bytes.slice(entry.dataStart, entry.dataStart + entry.compressed), entry.method, entry.expanded)
    if (data.length !== entry.expanded || crc32(data) !== entry.crc) throw new Error("ZIP payload integrity mismatch.")
    const localPath = root ? entry.name.slice(root.length + 1) : entry.name
    const local = new File([data], localPath.split("/").at(-1)!)
    Object.defineProperty(local, "webkitRelativePath", { value: "node-project/" + localPath })
    localFiles.push(local)
  }
  return localFiles
}

export async function readLocalNodeZip(file: File): Promise<LocalNodeFolder> {
  return readLocalNodeFolder(await extractLocalNodeZip(file, false))
}

export async function readLocalNodeArtifactZip(file: File): Promise<LocalNodeArtifact> {
  return readLocalNodeArtifactFolder(await extractLocalNodeZip(file, true))
}
