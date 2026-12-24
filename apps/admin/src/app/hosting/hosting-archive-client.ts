import { z } from "zod"
import { lifecycleAddress, lifecycleTargets, type LifecycleKind, type LifecycleTarget } from "./hosting-lifecycle-client"

export const archiveKinds = ["static", "node", "python"] as const
const revisionSchema = z.string().regex(/^[a-f0-9]{64}$/)
const retained = z.object({
  id: z.string(), kind: z.enum(["node", "python"]), name: z.string().min(1).nullable(),
  createdAt: z.string().nullable(), layout: z.enum(["draft", "provisioned", "unknown"]),
  state: z.enum(["retained", "needs-review"]),
}).strict()
const staticArchive = z.object({
  id: z.string(), name: z.string().min(1), createdAt: z.string(), revision: revisionSchema,
  port: z.number().int(), activeRelease: z.string().nullable(), releases: z.number().int().nonnegative(),
}).strict()
export type ArchivedProject = {
  id: string; kind: LifecycleKind; name: string | null; createdAt: string | null
  layout: "draft" | "provisioned" | "unknown"; state: "retained" | "needs-review"; revision?: string
}

async function read(url: string, token: string, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(30_000)
  const response = await fetch(url, {
    credentials: "same-origin", cache: "no-store",
    headers: token ? { "X-PocketHost-Node-Owner": token } : {},
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  if (!response.ok) throw new Error("Archive inventory or review unavailable")
  return response.json() as Promise<unknown>
}

export async function readArchivedProjects(kind: LifecycleKind, token: string, signal?: AbortSignal): Promise<ArchivedProject[]> {
  const [root, , prefix] = lifecycleTargets[kind]
  const raw = await read(root + "/archived", token, signal)
  const rows: ArchivedProject[] = kind === "static"
    ? z.object({ archives: z.array(staticArchive).max(32) }).strict().parse(raw).archives.map(row => ({
      ...row, kind: "static", layout: "provisioned", state: "retained",
    }))
    : z.object({ archives: z.array(retained).max(256) }).strict().parse(raw).archives
  const ids = new Set<string>()
  for (const row of rows) {
    if (row.kind !== kind || !new RegExp("^" + prefix + "-[a-f0-9]{32}$").test(row.id) ||
        ids.has(row.id) || (row.state === "retained" && (!row.name || !row.createdAt ||
          !Number.isFinite(Date.parse(row.createdAt)) || row.layout === "unknown")))
      throw new Error("Archive inventory identity unverified")
    ids.add(row.id)
  }
  return rows
}

export async function reviewArchiveRestore(target: LifecycleTarget, token: string, signal: AbortSignal) {
  if (target.kind === "static") {
    const current = (await readArchivedProjects("static", token, signal)).find(row => row.id === target.id)
    if (current?.state !== "retained" || current.name !== target.name) throw new Error("Archive identity changed")
    return revisionSchema.parse(current.revision)
  }
  const { url } = lifecycleAddress(target, "archive-revision")
  const review = z.object({ id: z.string(), name: z.string(), revision: revisionSchema,
    portReserved: z.boolean().optional(), catalogFull: z.boolean().optional(),
  }).parse(await read(url, token, signal))
  if (review.id !== target.id || review.name !== target.name) throw new Error("Archive identity changed")
  if (review.portReserved || review.catalogFull) throw new Error("Restore requires a free project slot and port")
  return review.revision
}

export async function restoreArchivedProject(target: LifecycleTarget, revision: string, token: string) {
  const { url, intent } = lifecycleAddress(target, "restore-archive")
  const response = await fetch(url, {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", "X-PocketHost-Intent": intent,
      ...(token ? { "X-PocketHost-Node-Owner": token } : {}) },
    body: JSON.stringify({ approved: true, expectedRevision: revisionSchema.parse(revision) }),
  })
  if (!response.ok) throw new Error("Restore outcome unconfirmed. Refresh before continuing.")
  const data: unknown = await response.json()
  if (target.kind === "static") {
    const { site } = z.object({ site: z.object({ id: z.string(), name: z.string(), state: z.literal("stopped"), pid: z.null() }) }).parse(data)
    if (site.id !== target.id || site.name !== target.name) throw new Error("Restore receipt changed")
  } else {
    const receipt = z.object({ restored: z.string(), state: z.enum(["stopped", "not-provisioned"]), revision: revisionSchema.optional() }).strict().parse(data)
    if (receipt.restored !== target.id || (receipt.state === "stopped" && receipt.revision !== revision) ||
        (receipt.revision !== undefined && receipt.revision !== revision)) throw new Error("Restore receipt changed")
  }
}

export async function verifyActiveArchiveTarget(target: LifecycleTarget, token: string, signal?: AbortSignal) {
  const [root] = lifecycleTargets[target.kind]
  const row = z.object({ id: z.string(), name: z.string() })
  const raw = await read(root, token, signal)
  const active = target.kind === "static" ? z.object({ sites: z.array(row) }).parse(raw).sites
    : z.object({ projects: z.array(row) }).parse(raw).projects
  const matching = active.filter(item => item.id === target.id)
  if (matching.length !== 1 || matching[0]?.name !== target.name)
    throw new Error("Restored project not found in active inventory")
}

export async function verifyArchivedOutcome(target: LifecycleTarget, token: string, restored: boolean) {
  const remaining = await readArchivedProjects(target.kind, token)
  if (remaining.some(row => row.id === target.id)) throw new Error("Archive still present")
  if (restored) await verifyActiveArchiveTarget(target, token)
  return remaining
}
