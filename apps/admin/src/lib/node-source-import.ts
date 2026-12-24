import { parseNodeDirectEntrypoint } from "../../../../src/shared/node-dependency-plan.ts"
import { NODE_ENTRY_SOURCE_BYTES, NODE_EXTRA_SOURCE_BYTES, NODE_EXTRA_SOURCE_TOTAL_BYTES, NODE_ASSET_SOURCE_BYTES, NODE_SOURCE_ENVELOPE_BYTES, nodeSourceEnvelopeBytes } from "../../../../src/shared/node-source-capacity.ts"
/** Load a fixed, bounded three-file Node entrypoint into the editor; never upload or execute. */
const FILES = ["package.json", "package-lock.json", "server.mjs"] as const
const MAX_TOTAL_BYTES = NODE_SOURCE_ENVELOPE_BYTES
const MAX_SOURCE_BYTES = NODE_ENTRY_SOURCE_BYTES

export interface LocalNodeFiles {
  manifest: string
  lockfile: string
  source: string
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error("Could not read selected Node files."))
    reader.onabort = () => reject(new Error("Node file selection was interrupted."))
    reader.onload = () => {
      if (!(reader.result instanceof ArrayBuffer)) {
        reject(new Error("Could not read selected Node files."))
        return
      }
      try {
        resolve(new TextDecoder("utf-8", { fatal: true }).decode(reader.result))
      } catch {
        reject(new Error("Selected Node text file is not valid UTF-8."))
      }
    }
    reader.readAsArrayBuffer(file)
  })
}

export async function readLocalNodeFiles(files: readonly File[]): Promise<LocalNodeFiles> {
  if (files.length !== FILES.length) {
    throw new Error("Select exactly package.json, package-lock.json and server.mjs.")
  }
  const selected = new Map<string, File>()
  let total = 0
  for (const file of files) {
    if (!FILES.some(name => name === file.name) ||
        selected.has(file.name) || file.webkitRelativePath) {
      throw new Error("Only the three root Node files are supported; duplicates and folders are not.")
    }
    if (!Number.isSafeInteger(file.size) || file.size < 1 ||
        (file.name === "server.mjs" && file.size > MAX_SOURCE_BYTES)) {
      throw new Error("Empty or oversized Node source file.")
    }
    total += file.size
    if (total > MAX_TOTAL_BYTES) throw new Error("Node source files exceed 1100 KiB.")
    selected.set(file.name, file)
  }
  if (!FILES.every(name => selected.has(name)))
    throw new Error("Select exactly package.json, package-lock.json and server.mjs.")

  const [manifest, lockfile, source] = await Promise.all(
    FILES.map(name => readFile(selected.get(name)!)),
  )
  if (source.includes("\0") || !source.trim() ||
      new Blob([source]).size > MAX_SOURCE_BYTES)
    throw new Error("Invalid or oversized Node entry source.")

  const parsed = parseNodeSource(manifest, lockfile, source)
  assertLocalEnvelope(parsed, {}, {})
  return parsed
}

function parseNodeSource(manifest: string, lockfile: string, source: string, expectedEntrypoint = "server.mjs"): LocalNodeFiles {
  let pkg: Record<string, unknown>
  let lock: Record<string, unknown>
  try {
    pkg = JSON.parse(manifest) as Record<string, unknown>
    lock = JSON.parse(lockfile) as Record<string, unknown>
  } catch {
    throw new Error("Invalid package.json or package-lock.json.")
  }
  if (!pkg || typeof pkg !== "object" || Array.isArray(pkg) ||
      !lock || typeof lock !== "object" || Array.isArray(lock) ||
      !pkg.scripts || typeof pkg.scripts !== "object" ||
      parseNodeDirectEntrypoint((pkg.scripts as Record<string, unknown>).start) !== expectedEntrypoint ||
      pkg.name !== lock.name || pkg.version !== lock.version) {
    throw new Error(expectedEntrypoint === "server.mjs"
      ? "Node manifest and lockfile must match; start must be node server.mjs."
      : "Node manifest and lockfile must match the reviewed direct Node entrypoint.")
  }
  return { manifest: JSON.stringify(pkg, null, 2),
    lockfile: JSON.stringify(lock, null, 2), source }
}


function assertLocalEnvelope(source: LocalNodeFiles, extraFiles: Record<string, string>, assetFiles: Record<string, string>) {
  if (nodeSourceEnvelopeBytes(JSON.stringify(JSON.parse(source.manifest)), JSON.stringify(JSON.parse(source.lockfile)), source.source, extraFiles, assetFiles) > NODE_SOURCE_ENVELOPE_BYTES)
    throw new Error("Node source files exceed 1100 KiB envelope.")
}

/** Explicit folder selection. No ZIP extraction, npm execution or arbitrary file paths. */
const TEXT_EXTRA =
  /^(?:src|public)\/(?:[A-Za-z0-9_-]+\/){0,6}[A-Za-z0-9_-][A-Za-z0-9._-]{0,79}\.(?:js|jsx|ts|tsx|css|html|json|svg|txt|md)$/
const ROOT_EXTRA =
  /^(?:index\.html|vite\.config\.(?:js|mjs|ts)|tsconfig(?:\.[a-z0-9_-]+)?\.json|postcss\.config\.(?:js|cjs)|tailwind\.config\.(?:js|ts))$/
const BINARY_EXTRA =
  /^(?:public|src\/assets)\/(?:[A-Za-z0-9_-]+\/){0,5}[A-Za-z0-9_-][A-Za-z0-9._-]{0,79}\.(?:png|jpg|jpeg|webp|gif|ico|woff2)$/

export interface LocalNodeFolder extends LocalNodeFiles {
  extraFiles: Record<string, string>
  assetFiles: Record<string, string>
}

function readBinaryBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error("Could not read selected binary asset."))
    reader.onabort = () => reject(new Error("Binary asset selection was interrupted."))
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Could not read selected binary asset."))
        return
      }
      const match = /^data:[^,]*;base64,([A-Za-z0-9+/]+={0,2})$/.exec(reader.result)
      if (!match) reject(new Error("Invalid local binary encoding."))
      else resolve(match[1]!)
    }
    reader.readAsDataURL(file)
  })
}
function assetSignature(path: string, base64: string): boolean {
  const header = atob(base64.slice(0, 24))
  const byte = (n: number) => header.charCodeAt(n)
  const name = path.split(".").at(-1)
  if (name === "png") return [137,80,78,71,13,10,26,10].every((n, i) => byte(i) === n)
  if (name === "jpg" || name === "jpeg") return byte(0) === 255 && byte(1) === 216 && byte(2) === 255
  if (name === "webp") return header.slice(0, 4) === "RIFF" && header.slice(8, 12) === "WEBP"
  if (name === "gif") return header.slice(0, 6) === "GIF87a" || header.slice(0, 6) === "GIF89a"
  if (name === "ico") return byte(0) === 0 && byte(1) === 0 && byte(2) === 1 && byte(3) === 0
  if (name === "woff2") return header.slice(0, 4) === "wOF2"
  return false
}
/** Only a reviewed direct alternative selects the compact path; never accept arbitrary commands. */
export class NodeDirectArtifactRequired extends Error {
  constructor() { super("Use verified artifact intake for this direct Node entrypoint.") }
}
/** Shared review fallback; an invalid source never becomes an implicit stage. */
export function needsLocalNodeArtifact(error: unknown) {
  return error instanceof NodeDirectArtifactRequired || (error instanceof Error && /^(?:Local Node folder must contain the three root files and at most 44 extras\.|Local binary assets exceed budget\.|Local Node text files exceed budget\.|Local Node files exceed 1100 KiB\.|Node source files exceed 1100 KiB envelope\.|Choose a Node ZIP archive up to 2 MiB\.|Node ZIP files exceed source budgets\.)$/.test(error.message))
}
async function inspectLocalFolderManifest(files: readonly File[]) {
  const candidates = files.filter(file => {
    const parts = file.webkitRelativePath.split("/")
    return parts.length === 2 && /^[A-Za-z0-9_-]{1,60}$/.test(parts[0] ?? "") &&
      parts[1] === "package.json" && file.name === "package.json"
  })
  if (candidates.length !== 1 || candidates[0]!.size < 1 || candidates[0]!.size > MAX_TOTAL_BYTES)
    return null
  const text = await readFile(candidates[0]!)
  try {
    const pkg: unknown = JSON.parse(text)
    const scripts = pkg && typeof pkg === "object" && !Array.isArray(pkg)
      ? (pkg as { scripts?: unknown }).scripts : null
    const entrypoint = scripts && typeof scripts === "object" && !Array.isArray(scripts)
      ? parseNodeDirectEntrypoint((scripts as { start?: unknown }).start) : null
    return { text, entrypoint }
  } catch { return { text, entrypoint: null } }
}
/** One top-level selected directory, fixed source layout, bounded text and binary budgets. */
export async function readLocalNodeFolder(files: readonly File[]): Promise<LocalNodeFolder> {
  if (files.length < FILES.length || files.length > 47)
    throw new Error("Local Node folder must contain the three root files and at most 44 extras.")
  const reviewedManifest = await inspectLocalFolderManifest(files)
  if (reviewedManifest?.entrypoint && reviewedManifest.entrypoint !== "server.mjs") throw new NodeDirectArtifactRequired()
  const selected = new Map<string, File>()
  let root: string | null = null
  let textBytes = 0
  let assetBytes = 0
  let textCount = 0
  let extraTextBytes = 0
  let assetCount = 0
  for (const file of files) {
    const parts = file.webkitRelativePath.split("/")
    if (parts.length < 2 || !/^[A-Za-z0-9_-]{1,60}$/.test(parts[0] ?? "") ||
        (root !== null && root !== parts[0])) {
      throw new Error("Select one local Node project folder.")
    }
    root = parts[0]!
    const name = parts.slice(1).join("/")
    const required = FILES.some(value => value === name)
    const binary = BINARY_EXTRA.test(name)
    const text = TEXT_EXTRA.test(name) || ROOT_EXTRA.test(name)
    if (name.length > 160 || selected.has(name) || !(required || text || binary) ||
        !Number.isSafeInteger(file.size) || file.size < 1) {
      throw new Error("Unsupported, duplicated or empty local Node project file.")
    }
    if (file.name !== parts.at(-1)) throw new Error("Local Node file name mismatch.")
    if (binary) {
      assetCount++
      assetBytes += file.size
      if (assetCount > 12 || file.size > NODE_ASSET_SOURCE_BYTES || assetBytes > 512 * 1024)
        throw new Error("Local binary assets exceed budget.")
    } else {
      if (!required) {
        textCount++
        extraTextBytes += file.size + name.length
      }
      textBytes += file.size + (required ? 0 : name.length)
      if (textCount > 32 || file.size > (name === "server.mjs" ? MAX_SOURCE_BYTES :
          required ? MAX_TOTAL_BYTES : NODE_EXTRA_SOURCE_BYTES) ||
          extraTextBytes > NODE_EXTRA_SOURCE_TOTAL_BYTES ||
          textBytes > MAX_TOTAL_BYTES)
        throw new Error("Local Node text files exceed budget.")
    }
    if (textBytes + assetBytes > MAX_TOTAL_BYTES) throw new Error("Local Node files exceed 1100 KiB.")
    selected.set(name, file)
  }
  if (!FILES.every(name => selected.has(name)))
    throw new Error("Local Node folder must include package.json, package-lock.json and server.mjs.")
  const [manifest, lockfile, source] = await Promise.all(
    FILES.map(name => name === "package.json" && reviewedManifest ? Promise.resolve(reviewedManifest.text) : readFile(selected.get(name)!)),
  )
  if (source.includes("\0") || !source.trim() || new Blob([source]).size > MAX_SOURCE_BYTES)
    throw new Error("Invalid or oversized Node entry source.")
  const parsed = parseNodeSource(manifest, lockfile, source)
  const extras: Record<string, string> = {}
  const assets: Record<string, string> = {}
  for (const name of [...selected.keys()].sort()) {
    if (FILES.some(required => required === name)) continue
    const file = selected.get(name)!
    if (BINARY_EXTRA.test(name)) {
      const encoded = await readBinaryBase64(file)
      if (!assetSignature(name, encoded))
        throw new Error("Binary asset does not match its filename extension.")
      assets[name] = encoded
    } else {
      const contents = await readFile(file)
      if (!contents.trim() || contents.includes("\0") ||
          new Blob([contents]).size > NODE_EXTRA_SOURCE_BYTES)
        throw new Error("Invalid local frontend text file.")
      extras[name] = contents
    }
  }
  assertLocalEnvelope(parsed, extras, assets)
  return { ...parsed, extraFiles: extras, assetFiles: assets }
}

/** Raw, reviewed source for the existing bounded artifact stage; retain original bytes. */
export const NODE_LOCAL_ARTIFACT_TOTAL = 8 * 1024 * 1024
export const NODE_LOCAL_ARTIFACT_FILES = 64
export const NODE_LOCAL_ARTIFACT_MEDIA = "application/vnd.pockethost.source-artifact.v1"
export type LocalArtifactEntry = { relative: string; bytes: number; sha256?: string }
export interface LocalNodeArtifact {
  files: ReadonlyArray<LocalArtifactEntry>
  bytes: number
  frame: Blob
}

async function artifactDigest(file: File): Promise<string | undefined> {
  // LAN HTTP does not guarantee SubtleCrypto. The host still verifies every byte.
  const subtle = globalThis.crypto?.subtle
  if (!subtle) return undefined
  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = reader.onabort = () => reject(new Error("Could not read reviewed source bytes."))
    reader.onload = () => reader.result instanceof ArrayBuffer ? resolve(reader.result) : reject(new Error("Could not read reviewed source bytes."))
    reader.readAsArrayBuffer(file)
  })
  const digest = new Uint8Array(await subtle.digest("SHA-256", buffer))
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("")
}

export async function readLocalNodeArtifactFolder(files: readonly File[]): Promise<LocalNodeArtifact> {
  if (files.length < FILES.length || files.length > NODE_LOCAL_ARTIFACT_FILES)
    throw new Error("Local Node artifact must contain the three root files and at most 64 total files.")
  const reviewedManifest = await inspectLocalFolderManifest(files)
  if (!reviewedManifest?.entrypoint) throw new Error("Node artifact requires one reviewed direct root Node entrypoint.")
  const entrypoint = reviewedManifest.entrypoint
  const requiredFiles = ["package.json", "package-lock.json", entrypoint]
  const selected = new Map<string, File>()
  const aliases = new Map<string, { spelling: string; file: boolean }>()
  let root: string | null = null
  let total = 0
  for (const file of files) {
    const parts = file.webkitRelativePath.split("/")
    if (parts.length < 2 || !/^[A-Za-z0-9_-]{1,60}$/.test(parts[0] ?? "") ||
        (root !== null && root !== parts[0])) throw new Error("Select one local Node project folder.")
    root = parts[0]!
    const name = parts.slice(1).join("/")
    const required = requiredFiles.includes(name)
    const binary = BINARY_EXTRA.test(name)
    if (name.length > 160 || file.name !== parts.at(-1) || selected.has(name) ||
        !(required || binary || TEXT_EXTRA.test(name) || ROOT_EXTRA.test(name)) ||
        !Number.isSafeInteger(file.size) || file.size < 1)
      throw new Error("Unsupported, duplicated or empty local Node project file.")
    const maxFile = binary ? NODE_ASSET_SOURCE_BYTES : name === entrypoint
      ? MAX_SOURCE_BYTES : required ? MAX_TOTAL_BYTES : NODE_EXTRA_SOURCE_BYTES
    if (file.size > maxFile || file.size > NODE_LOCAL_ARTIFACT_TOTAL - total)
      throw new Error("Local Node artifact exceeds source budget.")
    for (let depth = 1; depth < parts.length; depth++) {
      const spelling = parts.slice(1, depth + 1).join("/")
      const isFile = depth === parts.length - 1
      const prior = aliases.get(spelling.toLowerCase())
      if (prior && (prior.spelling !== spelling || prior.file || isFile))
        throw new Error("Conflicting local Node file paths.")
      aliases.set(spelling.toLowerCase(), { spelling, file: isFile })
    }
    selected.set(name, file)
    total += file.size
  }
  if (!requiredFiles.every(name => selected.has(name)))
    throw new Error("Local Node artifact is missing the reviewed root entrypoint or manifest files.")
  const records: LocalArtifactEntry[] = []
  const payloads: File[] = []
  const [lockfile, source] = await Promise.all([readFile(selected.get("package-lock.json")!), readFile(selected.get(entrypoint)!)])
  const manifest = reviewedManifest.text
  if (!source.trim() || source.includes("\0")) throw new Error("Invalid Node entry source.")
  parseNodeSource(manifest, lockfile, source, entrypoint)
  for (const relative of [...selected.keys()].sort()) {
    const file = selected.get(relative)!
    if (!requiredFiles.includes(relative)) {
      if (BINARY_EXTRA.test(relative)) {
        if (!assetSignature(relative, await readBinaryBase64(file)))
          throw new Error("Binary asset does not match its filename extension.")
      } else {
        const contents = await readFile(file)
        if (!contents.trim() || contents.includes("\0"))
          throw new Error("Invalid local frontend text file.")
      }
    }
    const sha256 = await artifactDigest(file)
    records.push(Object.freeze({ relative, bytes: file.size, ...(sha256 ? { sha256 } : {}) }))
    payloads.push(file)
  }
  const header = new TextEncoder().encode(JSON.stringify(records))
  if (header.byteLength > 64 * 1024) throw new Error("Local source inventory exceeds budget.")
  const prefix = new Uint8Array(4)
  new DataView(prefix.buffer).setUint32(0, header.byteLength)
  return Object.freeze({ files: Object.freeze(records), bytes: total,
    frame: new Blob([prefix, header, ...payloads], { type: NODE_LOCAL_ARTIFACT_MEDIA }) })
}
