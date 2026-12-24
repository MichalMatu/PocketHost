import type { LocalNodeArtifact } from "@/lib/node-source-import"
import { parseNodeDirectEntrypoint } from "../../../../../src/shared/node-dependency-plan.ts"

type FileIdentity = { relative: string; bytes: number; gitSha: string }
type CompactFile = FileIdentity & { sha256: string }

const invalid = () => new Error("Invalid verified Node artifact inventory")

// Metadata only, never recreate the editor's large file map.
export function verifiedArtifactFiles(raw: unknown, persisted: boolean): (FileIdentity | CompactFile)[] {
  if (!Array.isArray(raw) || raw.length < 3 || raw.length > 64) throw invalid()
  const seen = new Set<string>()
  let bytes = 0
  const files = raw.map(item => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw invalid()
    const { relative, bytes: size, gitSha, sha256 } = item as Record<string, unknown>
    if (typeof relative !== "string" || relative.length > 512 || seen.has(relative) ||
        relative.split("/").some(part => !part || part === "." || part === ".." || part.includes(String.fromCharCode(92)) || [...part].some(char => char.charCodeAt(0) < 32)) ||
        typeof size !== "number" || !Number.isSafeInteger(size) || size < 1 ||
        typeof gitSha !== "string" || !/^[a-f0-9]{40}$/.test(gitSha) ||
        (persisted && (typeof sha256 !== "string" || !/^[a-f0-9]{64}$/.test(sha256)))) throw invalid()
    seen.add(relative)
    bytes += size
    if (bytes > 8 * 1024 * 1024) throw invalid()
    const identity = { relative, bytes: size, gitSha }
    return persisted ? { ...identity, sha256: sha256 as string } : identity
  })
  for (const root of ["package.json", "package-lock.json"])
    if (!files.some(file => file.relative === root)) throw invalid()
  // Compact inventory carries one host-reviewed direct root; the host checks manifest and bytes.
  if (files.filter(file => parseNodeDirectEntrypoint("node " + file.relative) === file.relative).length !== 1) throw invalid()
  return files
}

export function verifiedCompactCandidate(raw: unknown, release: string | null, revision: number) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid()
  const value = raw as Record<string, unknown>
  if (value.kind !== "artifact" || !release || !/^r-[a-f0-9]{32}$/.test(release) ||
      value.release !== release || !Number.isSafeInteger(revision) || revision < 0 ||
      value.revision !== revision) throw invalid()
  return { kind: "artifact" as const, release, revision, files: verifiedArtifactFiles(value.files, true) }
}

export type LocalArtifactReview = LocalNodeArtifact & { attempted: boolean; acknowledged?: unknown }
export type NodeArtifactReview = ReturnType<typeof verifiedArtifactReview> | LocalArtifactReview

export type LocalArtifactStage = {
  kind: "local-node-artifact"
  frame: Blob
  expectedCandidate: string | null
  expectedRevision: number
}

export function sameLocalArtifactInventory(
  stored: ReturnType<typeof verifiedCompactCandidate>, review: LocalArtifactReview, hasAcknowledgement: boolean,
) {
  if (stored.files.length !== review.files.length) return false
  if (!hasAcknowledgement && review.files.some(file => !file.sha256)) return false
  const files = new Map(stored.files.map(file => [file.relative, file]))
  return review.files.every(file => {
    const actual = files.get(file.relative)
    return Boolean(actual && actual.bytes === file.bytes &&
      (!file.sha256 || ("sha256" in actual && actual.sha256 === file.sha256)))
  })
}
export type NodeCompactCandidate = ReturnType<typeof verifiedCompactCandidate>

export function verifiedArtifactReview(raw: unknown, selection: { repository: string; commit: string; directory: string }) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid()
  const value = raw as Record<string, unknown>
  if (value.kind !== "artifact" || value.repository !== selection.repository ||
      value.commit !== selection.commit || value.directory !== selection.directory ||
      typeof value.inventoryDigest !== "string" || !/^[a-f0-9]{64}$/.test(value.inventoryDigest))
    throw invalid()
  const files = verifiedArtifactFiles(value.files, false)
  const bytes = files.reduce((total, file) => total + file.bytes, 0)
  if (value.bytes !== bytes) throw invalid()
  return { ...selection, files, bytes, inventoryDigest: value.inventoryDigest }
}

export function sameArtifactInventory(left: { files: FileIdentity[] }, right: { files: FileIdentity[] }) {
  const identities = (files: FileIdentity[]) => files.map(({relative, bytes, gitSha}) =>
    ({relative, bytes, gitSha})).sort((a, b) => a.relative < b.relative ? -1 : a.relative > b.relative ? 1 : 0)
  return JSON.stringify(identities(left.files)) === JSON.stringify(identities(right.files))
}
