import { randomBytes, randomUUID } from 'node:crypto';
import { BACKUP_EXPORT_FOLDER, exportNodeResticSnapshot } from './node-backup-export.ts';
import { existsSync, lstatSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { absent, checkedDirectory } from './node-runit-storage.ts';
import { executeFixed, type Exec, type HostCommandResult, WorkspaceFiles } from './termux-admin.ts';
import {
  parseSnapshotRecords,
  ResticInventoryPressure,
  snapshotArgs,
  type SnapshotSelection,
  type ResticSnapshot,
} from './restic-snapshot-inventory.ts';
export type { ResticSnapshot } from './restic-snapshot-inventory.ts';

const RESTIC_BIN = '/data/data/com.termux/files/usr/bin/restic';
const TERMUX_FILES = '/data/data/com.termux/files';
const MAX_SNAPSHOTS = 40;
const RESTIC_OUTPUT_LIMIT = 170000;
const SNAPSHOT_ID = /^[a-f0-9]{64}$/;
const PROJECT_ID = /^(?:site|node|python)-[a-f0-9]{32}$/;
const PROJECT_STATE = '.local/state/pockethost/project-restic';
type BackupTag = 'pockethost-h3' | 'pockethost-node' | `pockethost-project-${string}`;

/** Restic may save a snapshot on exit 3 even though it skipped files. */
export class ResticBackupIncomplete extends Error {}

/**
 * Native Restic integration, restricted to the independently owned H3
 * workspace. Never accepts a caller-supplied executable, repository,
 * backup source, password file or arbitrary restore destination.
 */
export class ResticWorkspaceAdmin {
  private readonly files: WorkspaceFiles;
  private readonly state: string;
  private readonly backupTag: BackupTag;

  constructor(
    files: WorkspaceFiles,
    state = path.join(os.homedir(), '.local', 'state', 'pockethost', 'h3-restic'),
    backupTag: BackupTag = 'pockethost-h3',
  ) {
    this.files = files;
    this.state = state;
    this.backupTag = backupTag;
  }

  /** Only host-owned staged payloads; never pass a live project as a source. */
  static project(id: string, state = path.join(os.homedir(), PROJECT_STATE)) {
    if (!PROJECT_ID.test(id) || path.resolve(state) !== state)
      throw new RangeError('Invalid project backup scope');
    return new ResticWorkspaceAdmin(
      new WorkspaceFiles(path.join(state, 'payloads', id)),
      state,
      `pockethost-project-${id}`,
    );
  }

  private get projectScoped() {
    return this.backupTag.startsWith('pockethost-project-');
  }

  private prepare(createKey = false): { repository: string; passwordFile: string } {
    if (this.projectScoped) {
      const id = this.backupTag.slice('pockethost-project-'.length);
      if (!PROJECT_ID.test(id) || this.files.root !== path.join(this.state, 'payloads', id))
        throw new Error('Invalid project backup payload identity');
      if (absent(this.state) && createKey) mkdirSync(this.state, { recursive: true, mode: 0o700 });
      checkedDirectory(this.state);
      if ((lstatSync(this.state).mode & 0o077) !== 0)
        throw new Error('Unsafe project Restic state');
    } else {
      this.files.list();
      if (!existsSync(this.state)) mkdirSync(this.state, { recursive: true, mode: 0o700 });
    }
    const dir = lstatSync(this.state);
    if (!dir.isDirectory() || dir.isSymbolicLink()) throw new Error('Unsafe Restic state');
    const repository = path.join(this.state, 'repo');
    if (!absent(repository)) {
      if (this.projectScoped) checkedDirectory(repository);
      const stat = lstatSync(repository);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Unsafe Restic repository');
    }
    const passwordFile = path.join(this.state, 'password');
    if (absent(passwordFile) && createKey) {
      if (this.projectScoped && !absent(repository))
        throw new Error('Project repository key missing; reconciliation required');
      writeFileSync(passwordFile, randomBytes(48).toString('base64url') + '\n', {
        flag: 'wx',
        mode: 0o600,
      });
    }
    if (!existsSync(passwordFile)) throw new Error('Restic repository not initialized');
    const passwordStat = lstatSync(passwordFile);
    if (
      !passwordStat.isFile() ||
      passwordStat.isSymbolicLink() ||
      passwordStat.size < 32 ||
      passwordStat.size > 200 ||
      (passwordStat.mode & 0o077) !== 0 ||
      (this.projectScoped && (passwordStat.nlink !== 1 || passwordStat.uid !== process.getuid?.()))
    )
      throw new Error('Unsafe Restic password file');
    return { repository, passwordFile };
  }

  private isInitialized(repository: string): boolean {
    const config = path.join(repository, 'config');
    if (!existsSync(config)) return false;
    const stat = lstatSync(config);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Unsafe Restic config');
    return true;
  }

  private async restic(
    args: string[],
    run: Exec,
    timeout: number,
    createKey = false,
    cwd?: string,
  ): Promise<HostCommandResult> {
    const { repository, passwordFile } = this.prepare(createKey);
    const result = await run(RESTIC_BIN, ['-r', repository, ...args], {
      timeout,
      maxBuffer: 192000,
      outputLimit: RESTIC_OUTPUT_LIMIT,
      ...(cwd === undefined ? {} : { cwd }),
      env: {
        ...process.env,
        RESTIC_PASSWORD: undefined,
        RESTIC_PASSWORD_COMMAND: undefined,
        RESTIC_REPOSITORY: undefined,
        RESTIC_PASSWORD_FILE: passwordFile,
      },
    });
    if (args[0] === 'backup' && result.exit === 3)
      throw new ResticBackupIncomplete('Restic backup incomplete');
    if (result.exit !== 0) throw new Error('Restic command failed');
    return result;
  }

  async initialize(run: Exec = executeFixed): Promise<{ initialized: true }> {
    const { repository } = this.prepare(true);
    if (!this.isInitialized(repository)) {
      await this.restic(['init'], run, 100000);
      if (!this.isInitialized(repository)) throw new Error('Restic repository creation incomplete');
    }
    return { initialized: true };
  }

  async backup(run: Exec = executeFixed, attempt?: string): Promise<HostCommandResult> {
    if (attempt !== undefined && (!this.projectScoped || !/^[a-f0-9]{32}$/.test(attempt)))
      throw new RangeError('Invalid project backup attempt');
    const source = this.files.root;
    if (this.projectScoped) {
      checkedDirectory(source);
      if ((lstatSync(source).mode & 0o077) !== 0) throw new Error('Unsafe project backup payload');
    }
    await this.initialize(run);
    // Relative source avoids inaccessible Android ancestor xattrs (/data/data).
    // Node backup uses the same bounded source/port lock as runtime actions.
    // Do not archive ephemeral locks into a future staging-only restore.
    const exclusions =
      this.backupTag === 'pockethost-node'
        ? ['--exclude', '**/.node-ports.lock', '--exclude', '**/.node-runtime.lock']
        : [];
    return this.restic(
      [
        'backup',
        '--tag',
        this.backupTag,
        ...(attempt ? ['--tag', 'pockethost-attempt-' + attempt] : []),
        ...exclusions,
        '--',
        path.basename(source),
      ],
      run,
      600000,
      false,
      path.dirname(source),
    );
  }

  async snapshots(run: Exec = executeFixed): Promise<ResticSnapshot[]> {
    return this.readSnapshots(run);
  }

  /** Exact owned historical or attempt selection does not depend on the display window. */
  async projectSnapshot(id: string, run: Exec = executeFixed) {
    if (!this.projectScoped || !SNAPSHOT_ID.test(id))
      throw new RangeError('Invalid project snapshot');
    const matching = await this.readSnapshots(run, undefined, { id });
    if (matching.length !== 1) throw new RangeError('Unknown owned snapshot');
    return matching[0]!;
  }

  async projectAttempt(attempt: string, run: Exec = executeFixed) {
    if (!this.projectScoped || !/^[a-f0-9]{32}$/.test(attempt))
      throw new RangeError('Invalid backup attempt');
    return this.readSnapshots(run, undefined, { attempt });
  }

  /** Inventory independent of the current hosting catalog, including deleted IDs. */
  static async projectInventory(
    kind: 'site' | 'node' | 'python',
    state = path.join(os.homedir(), PROJECT_STATE),
    run: Exec = executeFixed,
    projectId?: string,
  ) {
    if (
      projectId !== undefined &&
      (!PROJECT_ID.test(projectId) || !projectId.startsWith(kind + '-'))
    )
      throw new RangeError('Invalid project backup scope');
    const host = this.project(projectId ?? kind + '-' + '0'.repeat(32), state);
    const configuration = host.inspectConfiguration();
    if (configuration === 'not-configured') return [];
    if (configuration !== 'configured')
      throw new Error('Project repository requires reconciliation');
    const records = await host.readSnapshots(run, projectId ? undefined : kind);
    return records.map(({ id, time, paths, logicalBytes, backupAttempt }) => ({
      snapshot: id,
      projectId: path.basename(paths[0]!),
      time,
      scope: 'full-project' as const,
      ...(backupAttempt !== undefined ? { backupAttempt } : {}),
      ...(logicalBytes !== undefined ? { logicalBytes } : {}),
    }));
  }

  private async readSnapshots(
    run: Exec,
    inventoryKind?: 'site' | 'node' | 'python',
    selection?: SnapshotSelection,
  ): Promise<ResticSnapshot[]> {
    const { repository } = this.prepare();
    if (!this.isInitialized(repository)) throw new Error('Restic repository not initialized');
    let result: HostCommandResult;
    try {
      result = await this.restic(
        snapshotArgs(this.backupTag, this.projectScoped, this.files.root, inventoryKind, selection),
        run,
        40000,
      );
    } catch (error) {
      if (
        inventoryKind &&
        error instanceof Error &&
        (error as NodeJS.ErrnoException).code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
      )
        throw new ResticInventoryPressure('Project backup inventory exceeds the overview budget');
      throw error;
    }
    if (inventoryKind && result.output.length >= RESTIC_OUTPUT_LIMIT)
      throw new ResticInventoryPressure('Project backup inventory exceeds the overview budget');
    return parseSnapshotRecords(
      result.output,
      this.state,
      this.files.root,
      this.backupTag,
      this.projectScoped,
      inventoryKind,
      selection,
    );
  }

  async exportNodeSnapshot(id: string, exportRoot: string, run: Exec = executeFixed) {
    if (this.backupTag !== 'pockethost-node') throw new Error('Node repository required');
    if (!SNAPSHOT_ID.test(id)) throw new RangeError('Invalid Restic snapshot ID');
    const { repository, passwordFile } = this.prepare();
    if (
      !this.isInitialized(repository) ||
      !(await this.snapshots(run)).some((item) => item.id === id)
    )
      throw new Error('Unknown owned Node snapshot');
    return exportNodeResticSnapshot({
      repository,
      passwordFile,
      exportRoot,
      snapshot: id,
      sourceRoot: this.files.root,
      run,
    });
  }

  async check(run: Exec = executeFixed): Promise<HostCommandResult> {
    const { repository } = this.prepare();
    if (!this.isInitialized(repository)) throw new Error('Restic repository not initialized');
    return this.restic(['check'], run, 600000);
  }

  async restoreToStaging(
    id: string,
    run: Exec = executeFixed,
    beforeProjectRestore?: (stagingId: string) => void,
  ): Promise<{ restoredTo: string }> {
    if (beforeProjectRestore && !this.projectScoped)
      throw new Error('Project staging receipt requires project scope');
    if (!SNAPSHOT_ID.test(id)) throw new RangeError('Invalid Restic snapshot ID');
    if (this.projectScoped) await this.projectSnapshot(id, run);
    else if (!(await this.snapshots(run)).some((item) => item.id === id))
      throw new RangeError('Unknown owned snapshot');
    const stagingId = 'restore-' + randomUUID();
    const destination = path.join(this.state, 'restores', stagingId);
    mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
    if (existsSync(destination)) throw new Error('Restore staging collision');
    if (this.projectScoped) checkedDirectory(path.dirname(destination));
    beforeProjectRestore?.(stagingId);
    await this.restic(
      ['restore', id, '--target', destination, ...(this.projectScoped ? ['--verify'] : [])],
      run,
      600000,
    );
    if (
      !existsSync(destination) ||
      !statSync(destination).isDirectory() ||
      lstatSync(destination).isSymbolicLink()
    )
      throw new Error('Restic staging failed verification');
    return { restoredTo: destination };
  }

  async forget(id: string, run: Exec = executeFixed): Promise<HostCommandResult> {
    if (this.projectScoped) throw new Error('Project snapshot deletion is not admitted');
    if (!SNAPSHOT_ID.test(id)) throw new RangeError('Invalid Restic snapshot ID');
    const known = await this.snapshots(run);
    if (!known.some((item) => item.id === id)) throw new RangeError('Unknown owned snapshot');
    return this.restic(['forget', '--prune', id], run, 600000);
  }

  private scopeRoots(scope: 'home' | 'prefix' | 'all'): string[] {
    const home = os.homedir();
    const prefix = '/data/data/com.termux/files/usr';
    if (scope === 'home') return [home];
    if (scope === 'prefix') return [prefix];
    if (scope === 'all') return [home, prefix];
    throw new RangeError('Unknown backup scope');
  }

  /** Real encrypted backup of chosen Termux scope; never recursively backs up the repository/key. */
  async backupScope(
    scope: 'home' | 'prefix' | 'all',
    run: Exec = executeFixed,
  ): Promise<HostCommandResult> {
    if (this.projectScoped) throw new Error('System backup requires system repository');
    const roots = this.scopeRoots(scope);
    await this.initialize(run);
    if (roots.some((root) => path.dirname(root) !== TERMUX_FILES))
      throw new Error('Unexpected Termux backup roots');
    // HOME and PREFIX are siblings: backup them relative to their readable parent.
    // Exclude both absolute and parent-relative repository/key paths.
    return this.restic(
      [
        'backup',
        '--tag',
        'pockethost-h34-' + scope,
        '--exclude',
        this.state,
        '--exclude',
        path.relative(TERMUX_FILES, this.state),
        '--exclude',
        path.join(os.homedir(), PROJECT_STATE),
        '--exclude',
        path.relative(TERMUX_FILES, path.join(os.homedir(), PROJECT_STATE)),
        '--exclude',
        path.join(os.homedir(), BACKUP_EXPORT_FOLDER),
        '--exclude',
        path.relative(TERMUX_FILES, path.join(os.homedir(), BACKUP_EXPORT_FOLDER)),
        '--exclude',
        path.join(os.homedir(), '.local/state/pockethost/node-restic/export-staging'),
        '--exclude',
        path.relative(
          TERMUX_FILES,
          path.join(os.homedir(), '.local/state/pockethost/node-restic/export-staging'),
        ),
        '--',
        ...roots.map((root) => path.basename(root)),
      ],
      run,
      600000,
      false,
      TERMUX_FILES,
    );
  }

  async scopeSnapshots(
    scope: 'home' | 'prefix' | 'all',
    run: Exec = executeFixed,
  ): Promise<ResticSnapshot[]> {
    if (this.projectScoped) throw new Error('System backup requires system repository');
    const roots = this.scopeRoots(scope);
    const { repository } = this.prepare();
    if (!this.isInitialized(repository)) throw new Error('Restic repository not initialized');
    const result = await this.restic(
      ['snapshots', '--json', '--tag', 'pockethost-h34-' + scope],
      run,
      40000,
    );
    const data: unknown = JSON.parse(result.output.trim());
    if (!Array.isArray(data) || data.length > 2000)
      throw new Error('Invalid system snapshot inventory');
    const records: ResticSnapshot[] = [];
    for (const item of data) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const snapshot = item as Record<string, unknown>;
      if (
        typeof snapshot.id !== 'string' ||
        !SNAPSHOT_ID.test(snapshot.id) ||
        typeof snapshot.time !== 'string' ||
        snapshot.time.length > 60 ||
        !Array.isArray(snapshot.paths) ||
        snapshot.paths.length !== roots.length ||
        !roots.every((root) => (snapshot.paths as string[]).includes(root))
      )
        continue;
      records.push({ id: snapshot.id, time: snapshot.time, paths: roots });
    }
    return records.sort((a, b) => b.time.localeCompare(a.time)).slice(0, MAX_SNAPSHOTS);
  }

  async restoreScopeToStaging(
    scope: 'home' | 'prefix' | 'all',
    id: string,
    run: Exec = executeFixed,
  ): Promise<{ restoredTo: string }> {
    if (!SNAPSHOT_ID.test(id)) throw new RangeError('Invalid Restic snapshot ID');
    const snapshots = await this.scopeSnapshots(scope, run);
    if (!snapshots.some((item) => item.id === id))
      throw new Error('Snapshot not in selected scope');
    const destination = path.join(this.state, 'restores', 'system-' + randomUUID());
    mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
    if (existsSync(destination)) throw new Error('Staging directory already exists');
    await this.restic(['restore', id, '--target', destination], run, 600000);
    if (
      !existsSync(destination) ||
      !lstatSync(destination).isDirectory() ||
      lstatSync(destination).isSymbolicLink()
    )
      throw new Error('System staging restore incomplete');
    return { restoredTo: destination };
  }

  async forgetScope(
    scope: 'home' | 'prefix' | 'all',
    id: string,
    run: Exec = executeFixed,
  ): Promise<HostCommandResult> {
    if (!SNAPSHOT_ID.test(id)) throw new RangeError('Invalid Restic snapshot ID');
    const snapshots = await this.scopeSnapshots(scope, run);
    if (!snapshots.some((item) => item.id === id))
      throw new Error('Unknown selected-scope snapshot');
    return this.restic(['forget', '--prune', id], run, 600000);
  }

  /** Read configuration evidence without prepare(), workspace creation or Restic execution. */
  inspectConfiguration(): 'configured' | 'not-configured' | 'unknown' {
    const read = (file: string) => {
      try {
        return lstatSync(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
      }
    };
    try {
      const state = read(this.state);
      if (!state) return 'not-configured';
      if (!state.isDirectory() || state.isSymbolicLink()) return 'unknown';
      const repository = path.join(this.state, 'repo');
      const repo = read(repository);
      const key = read(path.join(this.state, 'password'));
      if (!repo && !key) return 'not-configured';
      if (
        !repo?.isDirectory() ||
        repo.isSymbolicLink() ||
        !key?.isFile() ||
        key.isSymbolicLink() ||
        key.size < 32 ||
        key.size > 200 ||
        (key.mode & 0o077) !== 0
      )
        return 'unknown';
      const config = read(path.join(repository, 'config'));
      return config?.isFile() && !config.isSymbolicLink() ? 'configured' : 'unknown';
    } catch {
      return 'unknown';
    }
  }

  /** Summary only; encrypted repository key is never returned in the API. */
  status(): { initialized: boolean; repositoryPresent: boolean; keyPresent: boolean } {
    const repository = path.join(this.state, 'repo');
    const key = path.join(this.state, 'password');
    const present = existsSync(repository);
    if (!present && !existsSync(key))
      return {
        initialized: false,
        repositoryPresent: false,
        keyPresent: false,
      };
    const prepared = this.prepare();
    return {
      initialized: this.isInitialized(prepared.repository),
      repositoryPresent: present,
      keyPresent: true,
    };
  }
}
