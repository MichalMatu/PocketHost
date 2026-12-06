import { createStoppedNodeDataSnapshot, provisionOfflineNodeData } from "../../../src/modules/host/node-data-backup-lifecycle.ts"
import type { NodeProjectDataScope } from "../../../src/modules/host/node-project-data-scope.ts"
import type { NodeRunitHost } from "../../../src/modules/host/node-runit-host.ts"
import path from "node:path"
import os from "node:os"
import { existsSync, lstatSync, mkdirSync, readdirSync } from "node:fs"
import { BACKUP_EXPORT_FOLDER, MIGRATION_EXPORT_NAME } from "../../../src/modules/host/node-backup-export.ts"
import { checkedDirectory } from "../../../src/modules/host/node-runit-storage.ts"
import { exportNodeMigration } from "../../../src/modules/host/node-migration-export.ts"
import { restoreNodeMigration } from "../../../src/modules/host/node-migration-restore.ts"
import type { NodeProjectDataSnapshots } from "../../../src/modules/host/node-project-data-snapshot.ts"
import type { NodeProjectBackupHost } from "../../../src/modules/host/node-project-backup-host.ts"

/** One typed owner-authorized operation, under the existing Node API serialization. */
export async function runNodeBackupAction(host: NodeProjectBackupHost, operation: string, body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new RangeError("Invalid backup authorization")
  const input = body as Record<string, unknown>
  if (operation === "migration-export" || operation === "migration-restore")
    return runMigrationAction(operation, input)
  if (!["create", "restore", "export", "delete"].includes(operation)) throw new RangeError("Invalid backup operation")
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

function migrationPaths() {
  const home = os.homedir()
  const base = path.join(home, ".local", "state", "pockethost")
  return {
    roots: {
      projects: path.join(home, "PocketHost-NodeProjects"),
      data: path.join(base, "node-project-data"),
      snapshots: path.join(base, "node-project-data-snapshots"),
    },
    state: path.join(base, "node-restic"),
    stagingRoot: path.join(base, "node-migration-restores"),
    exportRoot: path.join(home, BACKUP_EXPORT_FOLDER),
  }
}

function privateDirectory(folder: string) {
  checkedDirectory(folder)
  if ((lstatSync(folder).mode & 0o077) !== 0) throw new Error("Unverified private migration directory")
}

export function readMigrationArchives() {
  const { exportRoot } = migrationPaths()
  if (!existsSync(exportRoot)) return []
  privateDirectory(exportRoot)
  const names = readdirSync(exportRoot).filter(name => MIGRATION_EXPORT_NAME.test(name))
  if (names.length > 64) throw new Error("Migration archive inventory limit")
  return names.sort().map(name => {
    const stat = lstatSync(path.join(exportRoot, name))
    if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== process.getuid?.() ||
        (stat.mode & 0o077) !== 0 || stat.size <= 0 || stat.size > 128 * 1024 * 1024)
      throw new Error("Unverified migration archive")
    return { name, bytes: stat.size }
  })
}

async function runMigrationAction(operation: "migration-export" | "migration-restore", input: Record<string, unknown>) {
  const { roots, state, exportRoot, stagingRoot } = migrationPaths()
  if (operation === "migration-export") {
    if (Object.keys(input).sort().join(",") !== "approved,projectId,release,snapshot" ||
        input.approved !== true || typeof input.projectId !== "string" ||
        !/^node-[a-f0-9]{32}$/.test(input.projectId) ||
        typeof input.release !== "string" || !/^r-[a-f0-9]{32}$/.test(input.release) ||
        typeof input.snapshot !== "string" || !/^snapshot-[a-f0-9]{32}$/.test(input.snapshot))
      throw new RangeError("Explicit selected migration inputs required")
    if (readMigrationArchives().length >= 64) throw new Error("Migration archive limit")
    const selection = { projectId: input.projectId, release: input.release, snapshot: input.snapshot }
    return { migrationExported: true, ...await exportNodeMigration({ roots, state, exportRoot, selection, approved: true }) }
  }
  if (Object.keys(input).sort().join(",") !== "approved,name" ||
      input.approved !== true || typeof input.name !== "string" || !MIGRATION_EXPORT_NAME.test(input.name))
    throw new RangeError("Explicit migration archive approval required")
  if (!readMigrationArchives().some(entry => entry.name === input.name)) throw new Error("Unknown migration archive")
  privateDirectory(state)
  if (!existsSync(stagingRoot)) {
    privateDirectory(path.dirname(stagingRoot))
    mkdirSync(stagingRoot, { mode: 0o700 })
  }
  privateDirectory(stagingRoot)
  if (readdirSync(stagingRoot).length >= 8) throw new Error("Migration recovery staging limit")
  const { restoredTo, ...receipt } = await restoreNodeMigration({
    roots, archive: path.join(exportRoot, input.name), state, stagingRoot, approved: true,
  })
  return { ...receipt, stagingId: path.basename(restoredTo) }
}

export function runNodeDataProvision(scope: NodeProjectDataScope, root: string, runtime: NodeRunitHost, projectId: string, body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).join(",") !== "approved" || (body as Record<string, unknown>).approved !== true)
    throw new RangeError("Explicit private data provisioning approval required")
  return { data: provisionOfflineNodeData(scope, root, projectId, id => runtime.status(id), true) }
}
