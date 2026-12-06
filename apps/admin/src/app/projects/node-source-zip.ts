import { readZipPayloadIndex } from "@/app/termux/zip-inventory"
import { crc32 } from "@/app/termux/zip-create"
import { readLocalNodeFolder, type LocalNodeFolder } from "@/lib/node-source-import"

const maxArchive = 2 * 1024 * 1024
const maxExpanded = (320 + 512) * 1024
const required = ["package.json", "package-lock.json", "server.mjs"]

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
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) { controller.enqueue(input); controller.close() },
  }).pipeThrough(new DecompressionStream("deflate-raw"))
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
export async function readLocalNodeZip(file: File): Promise<LocalNodeFolder> {
  if (!/\.zip$/i.test(file.name) || file.size < 22 || file.size > maxArchive)
    throw new Error("Choose a Node ZIP archive up to 2 MiB.")
  const bytes = await readBytes(file)
  const { entries, declaredBytes } = readZipPayloadIndex(bytes)
  const selected = entries.filter(entry => !entry.directory)
  if (declaredBytes > maxExpanded || selected.length < 3 || selected.length > 47 ||
      selected.some(entry => entry.expanded < 1 || entry.expanded > 320 * 1024))
    throw new Error("Node ZIP files exceed source budgets.")
  const names = new Set(selected.map(entry => entry.name))
  const root = required.every(name => names.has(name)) ? "" : selected[0]!.name.split("/")[0]!
  if (root && (!/^[A-Za-z0-9_-]{1,60}$/.test(root) ||
      !selected.every(entry => entry.name.startsWith(root + "/")) ||
      !required.every(name => names.has(root + "/" + name))))
    throw new Error("ZIP must contain one Node project with package.json, package-lock.json and server.mjs.")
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
  return readLocalNodeFolder(localFiles)
}
