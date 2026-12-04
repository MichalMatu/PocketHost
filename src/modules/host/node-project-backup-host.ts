import { readdirSync, existsSync, lstatSync, openSync, closeSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NodeProjectHost, type NodeProjectSummary } from './node-project-host.ts';
import { WorkspaceFiles, type Exec, executeFixed } from './termux-admin.ts';
import { ResticWorkspaceAdmin } from './termux-restic-admin.ts';
import { BACKUP_EXPORT_FOLDER } from './node-backup-export.ts';
import { releaseRecoveryLock } from './termux-file-attestation.ts';

/**
 * M2 scoped, independent encrypted Restic repository for PocketHost-created
 * Node projects. Reuses the existing Restic adapter, never backs up HOME,
 * Termux PREFIX or externally managed applications.
 *
 * Restores are staging-only: never overwrite live source or process markers.
 * All mutating methods need a separate explicit caller approval.
 */
export class NodeProjectBackupHost {
  private readonly root: string;
  private readonly projects: NodeProjectHost;
  private readonly restic: ResticWorkspaceAdmin;
  private readonly exportRoot: string;

  constructor(
    root = path.join(os.homedir(), 'PocketHost-NodeProjects'),
    state = path.join(os.homedir(), '.local', 'state', 'pockethost', 'node-restic'),
    exportRoot = path.join(os.homedir(), BACKUP_EXPORT_FOLDER),
  ) {
    this.root = root;
    this.exportRoot = exportRoot;
    this.projects = new NodeProjectHost(root);
    this.restic = new ResticWorkspaceAdmin(new WorkspaceFiles(root), state, 'pockethost-node');
  }
  status(): { initialized: boolean; repositoryPresent: boolean; keyPresent: boolean } {
    return this.restic.status();
  }
  inspectConfiguration(): ReturnType<ResticWorkspaceAdmin['inspectConfiguration']> {
    return this.restic.inspectConfiguration();
  }
  private inspectScope(root: string, projects: readonly NodeProjectSummary[]): void {
    if (projects.length === 0) {
      throw new Error('At least one explicitly created PocketHost Node project is required');
    }
    // Scope is exact, not the whole Termux HOME or a directory containing
    // an unrelated application. Refuse in-flight deployments and foreign files.
    if (!path.isAbsolute(root) || root.includes('..')) {
      throw new Error('Unsafe Node backup source root');
    }
    const projectIds = new Set(projects.map((project) => project.id));
    const exact = (
      folder: string,
      allowed: ReadonlySet<string>,
      directories: ReadonlySet<string>,
    ) => {
      for (const entry of readdirSync(folder, { withFileTypes: true })) {
        if (!allowed.has(entry.name) || entry.isSymbolicLink()) {
          throw new Error('Unexpected entry in private Node backup scope');
        }
        const stat = lstatSync(path.join(folder, entry.name));
        if (
          stat.uid !== process.getuid?.() ||
          (stat.mode & 0o077) !== 0 ||
          (directories.has(entry.name) ? !entry.isDirectory() : !entry.isFile() || stat.nlink !== 1)
        ) {
          throw new Error('Invalid owned Node backup entry');
        }
      }
    };
    exact(root, projectIds, projectIds);
    const marker = new Set(['.pockethost-node.json', '.pockethost-node-runtime.json', 'releases']);
    const attested = new NodeProjectHost(root);
    for (const project of projects) {
      const folder = path.join(root, project.id);
      exact(folder, marker, new Set(['releases']));
      const releases = path.join(folder, 'releases');
      for (const item of readdirSync(releases, { withFileTypes: true })) {
        if (!/^r-[a-f0-9]{32}$/.test(item.name) || !item.isDirectory() || item.isSymbolicLink()) {
          throw new Error('Unexpected release in private Node backup scope');
        }
        // The source attestation determines the ONLY allowed nested files.
        // Runtime uploads/databases and generated build/dependency directories
        // remain outside this release-only backup contract.
        const verified = attested.release(project.id, item.name);
        const extra = Object.keys(verified.source.extraFiles ?? {});
        const assets = Object.keys(verified.source.assetFiles ?? {});
        const manifestFiles = [
          'package.json',
          'package-lock.json',
          'server.mjs',
          '.pockethost-node-source.json',
          ...(extra.length || assets.length ? ['.pockethost-node-extra-files.json'] : []),
          ...(assets.length ? ['.pockethost-node-asset-files.json'] : []),
          ...extra,
          ...assets,
        ];
        const expected = new Map<string, { names: Set<string>; directories: Set<string> }>();
        for (const filename of manifestFiles) {
          const parts = filename.split('/');
          for (let depth = 0; depth < parts.length; depth++) {
            const relative = parts.slice(0, depth).join('/');
            if (!expected.has(relative)) {
              expected.set(relative, { names: new Set(), directories: new Set() });
            }
            const entries = expected.get(relative)!;
            entries.names.add(parts[depth]!);
            if (depth < parts.length - 1) entries.directories.add(parts[depth]!);
          }
        }
        const dir = path.join(releases, item.name);
        for (const [relative, entries] of expected) {
          exact(path.join(dir, relative), entries.names, entries.directories);
        }
      }
    }
    if (existsSync(path.join(root, '.node-ports.lock'))) {
      throw new Error('Node deployment in progress: backup refused');
    }
  }
  private requireCreatedProjects(): void {
    this.inspectScope(this.root, this.projects.list());
  }
  private inspectRestored(root: string): number {
    const restored = new NodeProjectHost(root);
    const projects = restored.list();
    this.inspectScope(root, projects);
    for (const project of projects) {
      const releases = restored.candidates(project.id);
      for (const candidate of releases) {
        if (candidate.sourceIntegrity !== 'verified') {
          throw new Error('Restored Node source lacks verified digest');
        }
        restored.release(project.id, candidate.id);
      }
    }
    return projects.length;
  }
  async backup(approved: boolean, run: Exec = executeFixed): Promise<{ output: string }> {
    if (approved !== true) throw new Error('Explicit Node backup approval required');
    this.requireCreatedProjects();
    // The same exclusive lock is used by Node runtime deploy/stop.
    // A crash leaves the lock in place for manual owner reconciliation.
    const lock = path.join(this.root, '.node-ports.lock');
    const fd = openSync(lock, 'wx', 0o600);
    closeSync(fd);
    try {
      const result = await this.restic.backup(run);
      if (result.exit !== 0) throw new Error('Owned Node Restic backup failed');
      return { output: result.output };
    } finally {
      rmSync(lock);
    }
  }
  async exportSnapshot(snapshot: string, approved: boolean, run: Exec = executeFixed) {
    if (approved !== true) throw new Error('Explicit Node export approval required');
    if (!/^[a-f0-9]{64}$/.test(snapshot)) throw new RangeError('Invalid Node snapshot');
    return this.withSnapshotLock(() =>
      this.restic.exportNodeSnapshot(snapshot, this.exportRoot, run),
    );
  }

  async deleteSnapshot(snapshot: string, approved: boolean, run: Exec = executeFixed) {
    if (approved !== true) throw new Error('Explicit Node deletion approval required');
    if (!/^[a-f0-9]{64}$/.test(snapshot)) throw new RangeError('Invalid Node snapshot');
    return this.withSnapshotLock(async () => {
      await this.restic.forget(snapshot, run);
      const remaining = await this.restic.snapshots(run);
      if (remaining.some((item) => item.id === snapshot))
        throw new Error('Snapshot deletion unconfirmed; refresh inventory before retrying');
      return { snapshotDeleted: true as const, snapshot };
    });
  }

  private async withSnapshotLock<T>(operation: () => Promise<T>): Promise<T> {
    const root = lstatSync(this.root);
    if (
      !root.isDirectory() ||
      root.isSymbolicLink() ||
      (process.getuid && root.uid !== process.getuid())
    )
      throw new Error('Unverified Node project root');
    const lock = path.join(this.root, '.node-ports.lock');
    const fd = openSync(lock, 'wx', 0o600);
    try {
      return await operation();
    } finally {
      try {
        releaseRecoveryLock(fd, lock);
      } finally {
        closeSync(fd);
      }
    }
  }

  async snapshots(run: Exec = executeFixed) {
    return this.restic.snapshots(run);
  }
  async restoreToStaging(
    snapshot: string,
    approved: boolean,
    run: Exec = executeFixed,
  ): Promise<{ restoredTo: string; verifiedProjects: number }> {
    if (approved !== true) throw new Error('Explicit Node restore approval required');
    const restored = await this.restic.restoreToStaging(snapshot, run);
    // The repo snapshots exactly the private project root basename.
    // Never apply the contents to a live source directory or runit unit.
    const entries = readdirSync(restored.restoredTo);
    if (entries.length !== 1 || entries[0] !== path.basename(this.root)) {
      throw new Error('Unexpected restored Node scope structure');
    }
    const verifiedProjects = this.inspectRestored(
      path.join(restored.restoredTo, path.basename(this.root)),
    );
    return { restoredTo: restored.restoredTo, verifiedProjects };
  }
  async check(run: Exec = executeFixed) {
    return this.restic.check(run);
  }
}
