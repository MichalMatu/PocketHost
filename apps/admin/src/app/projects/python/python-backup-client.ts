import { z } from "zod"
import { request, type PythonProject } from "./python-project-client"

const projectId = z.string().regex(/^python-[a-f0-9]{32}$/)
const snapshotId = z.string().regex(/^snapshot-[a-f0-9]{32}$/)
const snapshot = z.object({
  snapshot: snapshotId,
  projectId,
  release: z.string().regex(/^r-[a-f0-9]{32}$/),
  createdAt: z.string().refine(value => Number.isFinite(Date.parse(value))),
  files: z.number().int().min(0).max(400),
  bytes: z.number().int().min(0).max(32 * 1024 * 1024),
  integrity: z.enum(["byte-verified", "not-checked"]),
  databaseConsistency: z.literal("not-checked"),
})
const verified = snapshot.extend({ integrity: z.literal("byte-verified") })
const staged = verified.extend({
  staging: z.string().regex(/^restore-[a-f0-9]{32}$/),
  restoredLive: z.literal(false),
})
export type PythonSnapshot = z.infer<typeof snapshot>
export type PythonStagedSnapshot = z.infer<typeof staged>

const route = (id: string) => "/" + projectId.parse(id) + "/snapshots"
function matches(a: PythonSnapshot, b: PythonSnapshot) {
  return a.snapshot === b.snapshot && a.projectId === b.projectId && a.release === b.release &&
    a.createdAt === b.createdAt && a.files === b.files && a.bytes === b.bytes &&
    a.databaseConsistency === b.databaseConsistency
}

export async function readPythonSnapshots(id: string, token: string) {
  const rows = z.object({ snapshots: z.array(snapshot).max(64) }).parse(await request(route(id), token)).snapshots
  if (rows.some(row => row.projectId !== id) || new Set(rows.map(row => row.snapshot)).size !== rows.length)
    throw new Error("Python snapshot inventory identity changed.")
  return rows
}

export async function capturePythonSnapshot(project: PythonProject, token: string) {
  if (project.state !== "stopped" || !project.activeRelease) throw new Error("Stop the verified Python runtime first.")
  const created = z.object({ snapshot: verified }).parse(await request(route(project.id), token,
    { expectedRelease: project.activeRelease, approved: true })).snapshot
  if (created.projectId !== project.id || created.release !== project.activeRelease)
    throw new Error("Python snapshot identity changed.")
  const rows = await readPythonSnapshots(project.id, token)
  if (!rows.some(row => matches(row, created))) throw new Error("Python snapshot capture not confirmed by inventory.")
  return { rows, created }
}

export async function verifyPythonSnapshot(id: string, selected: PythonSnapshot, token: string) {
  if (selected.projectId !== id) throw new Error("Snapshot belongs to another project.")
  const result = z.object({ snapshot: verified }).parse(await request(
    route(id) + "/" + snapshotId.parse(selected.snapshot) + "/verify", token, {},
  )).snapshot
  if (!matches(result, selected)) throw new Error("Python snapshot identity changed.")
  return result
}

export async function stagePythonSnapshot(id: string, selected: PythonSnapshot, token: string) {
  if (selected.projectId !== id) throw new Error("Snapshot belongs to another project.")
  const result = z.object({ snapshot: staged }).parse(await request(
    route(id) + "/" + snapshotId.parse(selected.snapshot) + "/stage", token, { approved: true },
  )).snapshot
  if (!matches(result, selected)) throw new Error("Python staged snapshot identity changed.")
  return result
}
