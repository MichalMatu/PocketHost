import { z } from "zod"
import { lifecycleTargets, type LifecycleKind } from "./hosting-lifecycle-client"

const snapshotId = z.string().regex(/^[a-f0-9]{64}$/)
const row = z.object({
  snapshot: snapshotId, projectId: z.string(), time: z.string().refine(value => Number.isFinite(Date.parse(value))),
  scope: z.literal("full-project"), logicalBytes: z.number().int().nonnegative().optional(),
  quality: z.literal("incomplete").optional(),
}).strict()
const inventory = z.object({ snapshots: z.array(row).max(2000), enabled: z.boolean() }).strict()
const captureReceipt = z.object({
  snapshot: snapshotId, projectId: z.string(), scope: z.literal("full-project"), bytes: z.number().int().nonnegative(),
}).strict()
const stageReceipt = z.object({
  projectId: z.string(), snapshot: snapshotId,
  stagingId: z.string().regex(/^restore-[a-f0-9-]{36}$/),
  verified: z.literal(true), restoredLive: z.literal(false),
}).strict()

const checkIdentity = { projectId: z.string(), snapshot: snapshotId }
const restoreStatus = z.discriminatedUnion("state", [
  z.object({ ...checkIdentity, state: z.literal("verified"), stagingId: stageReceipt.shape.stagingId }).strict(),
  z.object({ ...checkIdentity, state: z.literal("none") }).strict(),
  z.object({ ...checkIdentity, state: z.literal("unconfirmed") }).strict(),
])

export type ProjectBackup = z.infer<typeof row>
export type ProjectBackupInventory = z.infer<typeof inventory>
export type ProjectBackupTarget = { kind: LifecycleKind; id: string }

function address(kind: LifecycleKind, id?: string) {
  const [root, intent, prefix] = lifecycleTargets[kind]
  const validId = new RegExp("^" + prefix + "-[a-f0-9]{32}$")
  if (id !== undefined && !validId.test(id)) throw new Error("Invalid project backup identity")
  return { url: root + (id === undefined ? "" : "/" + id) + "/project-backups", intent, validId }
}

export class ProjectBackupInventoryPressure extends Error {}

async function request(url: string, token: string, options: RequestInit, rootInventory = false) {
  const response = await fetch(url, {
    credentials: "same-origin", cache: "no-store", ...options,
    headers: { ...(token ? { "X-PocketHost-Node-Owner": token } : {}), ...options.headers },
  })
  if (!response.ok) {
    if (rootInventory && response.status === 409) {
      const error = z.object({ error: z.literal("project-backup-inventory-pressure") }).strict()
        .safeParse(await response.json().catch(() => null))
      if (error.success) throw new ProjectBackupInventoryPressure("Project backup inventory exceeds the overview limit")
    }
    throw new Error("Project backup operation unavailable or unconfirmed")
  }
  return response.json() as Promise<unknown>
}

export async function readProjectBackups(kind: LifecycleKind, token: string, id?: string, signal?: AbortSignal) {
  const { url, validId } = address(kind, id)
  const timeout = AbortSignal.timeout(60_000)
  const result = inventory.parse(await request(url, token, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  }, id === undefined))
  if (result.snapshots.some(item => !validId.test(item.projectId) || (id !== undefined && item.projectId !== id)) ||
      new Set(result.snapshots.map(item => item.snapshot)).size !== result.snapshots.length)
    throw new Error("Project backup inventory identity changed")
  return result
}

export async function captureProjectBackup(target: ProjectBackupTarget, archived: boolean, token: string) {
  const { url, intent } = address(target.kind, target.id)
  const result = captureReceipt.parse(await request(url, token, {
    method: "POST", headers: { "Content-Type": "application/json", "X-PocketHost-Intent": intent },
    body: JSON.stringify({ approved: true, archived }),
  }))
  if (result.projectId !== target.id) throw new Error("Project backup receipt identity changed")
  const current = await readProjectBackups(target.kind, token, target.id)
  if (!current.snapshots.some(item => item.snapshot === result.snapshot))
    throw new Error("Project backup not confirmed by inventory")
  return current
}

export async function stageProjectBackup(target: ProjectBackupTarget, selected: ProjectBackup, token: string) {
  if (selected.projectId !== target.id) throw new Error("Snapshot belongs to another project")
  if (selected.quality === "incomplete") throw new Error("Incomplete backup cannot be restored")
  const { url, intent } = address(target.kind, target.id)
  const result = stageReceipt.parse(await request(url + "/" + snapshotId.parse(selected.snapshot) + "/stage", token, {
    method: "POST", headers: { "Content-Type": "application/json", "X-PocketHost-Intent": intent },
    body: JSON.stringify({ approved: true }),
  }))
  if (result.projectId !== target.id || result.snapshot !== selected.snapshot)
    throw new Error("Staging receipt identity changed")
  return result
}


export async function readProjectRestoreStatus(target: ProjectBackupTarget, selected: ProjectBackup, token: string, signal?: AbortSignal) {
  if (selected.projectId !== target.id) throw new Error("Snapshot belongs to another project")
  const { url } = address(target.kind, target.id)
  const timeout = AbortSignal.timeout(30_000)
  const result = restoreStatus.parse(await request(url + "/" + snapshotId.parse(selected.snapshot) + "/stage", token, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  }))
  if (result.projectId !== target.id || result.snapshot !== selected.snapshot)
    throw new Error("Staging receipt identity changed")
  return result
}
