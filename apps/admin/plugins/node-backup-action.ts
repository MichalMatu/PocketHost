import { createStoppedNodeDataSnapshot } from "../../../src/modules/host/node-data-backup-lifecycle.ts"
import type { NodeRunitHost } from "../../../src/modules/host/node-runit-host.ts"
import path from "node:path"
import type { NodeProjectDataSnapshots } from "../../../src/modules/host/node-project-data-snapshot.ts"
import type { NodeProjectBackupHost } from "../../../src/modules/host/node-project-backup-host.ts"

/** One typed owner-authorized operation, under the existing Node API serialization. */
export async function runNodeBackupAction(host: NodeProjectBackupHost, operation: "create" | "restore" | "export" | "delete", body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new RangeError("Invalid backup authorization")
  const input = body as Record<string, unknown>
  if (operation === "create") {
    if (Object.keys(input).join(",") !== "approved" || input.approved !== true)
      throw new RangeError("Explicit scoped backup authorization required")
    const previous = host.status().initialized ? await host.snapshots() : []
    await host.backup(true)
    const observed = await host.snapshots()
    const added = observed.filter(item => !previous.some(old => old.id === item.id))
    if (added.length !== 1) throw new Error("New Node snapshot not confirmed")
    return { backupCreated: true, snapshot: added[0]!.id, backup: host.status() }
  }
  if (Object.keys(input).sort().join(",") !== "approved,snapshot" ||
      input.approved !== true || typeof input.snapshot !== "string" ||
      !/^[a-f0-9]{64}$/.test(input.snapshot))
    throw new RangeError("Explicit snapshot authorization required")
  if (operation === "export") {
    const receipt = await host.exportSnapshot(input.snapshot, true)
    return { backupExported: true, ...receipt }
  }
  if (operation === "delete") return host.deleteSnapshot(input.snapshot, true)
  const result = await host.restoreToStaging(input.snapshot, true)
  return { restoredToStaging: true, verifiedProjects: result.verifiedProjects }
}

/** Create checked data snapshots offline or restore to isolated staging only. */
export function runNodeDataAction(host: NodeProjectDataSnapshots, root: string, runtime: NodeRunitHost, projectId: string, snapshot: string | undefined, body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).join(",") !== "approved" ||
      (body as Record<string, unknown>).approved !== true)
    throw new RangeError("Explicit Node data action approval required")
  if (!snapshot) {
    const result = createStoppedNodeDataSnapshot(host, root, projectId, id => runtime.status(id), true)
    return { snapshotCreated: true, ...result }
  }
  const restored = host.restoreToStaging(projectId, snapshot, true)
  return { restoredToStaging: true, projectId, snapshot,
    stagingId: path.basename(restored.restoredTo), files: restored.files }
}
