import { lstatSync, mkdtempSync, realpathSync, rmSync, statfsSync } from 'node:fs';
import path from 'node:path';
import {
  BACKUP_EXPORT_FOLDER,
  publishCheckedResticArchive,
  snapshotRecord,
} from './node-backup-export.ts';
import { withNodeMigrationPayload } from './node-migration-payload.ts';
import type { MigrationRoots, MigrationSelection } from './node-project-migration.ts';
import { executeFixed, type Exec } from './termux-admin.ts';

const BIN = '/data/data/com.termux/files/usr/bin/';
const RESERVE = 256 * 1024 * 1024;

function ownedDirectory(folder: string, privateMode: boolean) {
  const stat = lstatSync(folder);
  if (
    !path.isAbsolute(folder) ||
    realpathSync(folder) !== folder ||
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    stat.uid !== process.getuid?.() ||
    (privateMode && (stat.mode & 0o077) !== 0)
  ) {
    throw new Error('Unverified migration export directory');
  }
}

function overlaps(a: string, b: string): boolean {
  return a === b || a.startsWith(b + path.sep) || b.startsWith(a + path.sep);
}

/** Native Restic, a fresh local repository and the existing separate recovery key. */
export async function exportNodeMigration(options: {
  roots: MigrationRoots;
  selection: MigrationSelection;
  state: string;
  exportRoot: string;
  approved: boolean;
  run?: Exec;
  freeBytes?: (folder: string) => number;
}) {
  const { roots, selection, state, exportRoot } = options;
  if (options.approved !== true) throw new Error('Explicit migration export approval required');
  ownedDirectory(state, true);
  ownedDirectory(path.dirname(exportRoot), false);
  if (
    path.basename(state) !== 'node-restic' ||
    path.basename(exportRoot) !== BACKUP_EXPORT_FOLDER ||
    path.resolve(exportRoot) !== exportRoot ||
    overlaps(state, exportRoot) ||
    Object.values(roots).some((root) => overlaps(root, state) || overlaps(root, exportRoot))
  ) {
    throw new Error('Unsafe migration export scope');
  }
  const passwordFile = path.join(state, 'password');
  const key = lstatSync(passwordFile);
  if (
    !key.isFile() ||
    key.isSymbolicLink() ||
    key.nlink !== 1 ||
    key.uid !== process.getuid?.() ||
    (key.mode & 0o077) !== 0 ||
    key.size < 32 ||
    key.size > 200
  ) {
    throw new Error('Unverified migration recovery key');
  }
  const free =
    options.freeBytes ??
    ((folder) => {
      const stat = statfsSync(folder);
      return stat.bavail * stat.bsize;
    });
  // Detached data is capped at 32 MiB; reserve space for payload, repository and TAR.
  if (free(state) < RESERVE || free(path.dirname(exportRoot)) < RESERVE) {
    throw new Error('Insufficient migration export space');
  }
  const run = options.run ?? executeFixed;
  const end = Date.now() + 540000;
  const env = {
    ...process.env,
    RESTIC_PASSWORD: undefined,
    RESTIC_PASSWORD_COMMAND: undefined,
    RESTIC_REPOSITORY: undefined,
    RESTIC_PASSWORD_FILE: passwordFile,
  };
  async function command(binary: string, args: string[], cwd?: string) {
    const timeout = end - Date.now();
    if (timeout <= 0) throw new Error('Migration export time budget exceeded');
    const result = await run(BIN + binary, args, {
      timeout,
      maxBuffer: 192000,
      outputLimit: 170000,
      env,
      ...(cwd === undefined ? {} : { cwd }),
    });
    if (result.exit !== 0) throw new Error('Migration export command failed');
    return result.output;
  }

  const stage = mkdtempSync(path.join(state, 'migration-job-'));
  const repository = path.join(stage, 'repo');
  const restic = (args: string[], cwd?: string) =>
    command('restic', ['--no-cache', '-r', repository, ...args], cwd);
  try {
    const snapshot = await withNodeMigrationPayload(roots, selection, stage, async (payload) => {
      await restic(['init']);
      await restic(
        ['backup', '--tag', 'pockethost-node-migration', '--', path.basename(payload)],
        stage,
      );
      const record = snapshotRecord(await restic(['snapshots', '--json']));
      if (record.paths.length !== 1 || record.paths[0] !== payload) {
        throw new Error('Migration snapshot scope mismatch');
      }
      await restic(['check', '--read-data']);
      return record;
    });
    // The plaintext payload has been removed before publishing the archive.
    const receipt = await publishCheckedResticArchive(
      stage,
      exportRoot,
      {
        scope: 'pockethost-node-migration',
        sourceSnapshot: snapshot.id,
        copiedSnapshot: snapshot.id,
        tree: snapshot.tree,
      },
      end,
      command,
    );
    return { ...receipt, snapshot: snapshot.id, projectId: selection.projectId };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
