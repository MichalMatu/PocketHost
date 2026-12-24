import { lstatSync, mkdtempSync, realpathSync, rmSync, statfsSync } from 'node:fs';
import path from 'node:path';
import { BACKUP_EXPORT_FOLDER, snapshotRecord } from './node-backup-export.ts';
import { admitRestoredMigrationPayload } from './node-migration-admission.ts';
import { withVerifiedMigrationArchive } from './node-migration-archive.ts';
import type { MigrationRoots } from './node-project-migration.ts';
import { executeFixed, type Exec } from './termux-admin.ts';

const RESTIC = '/data/data/com.termux/files/usr/bin/restic';
const RESERVE = 256 * 1024 * 1024;
const DATA_NAME = /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u;

function privateDirectory(folder: string) {
  const stat = lstatSync(folder);
  if (
    !path.isAbsolute(folder) ||
    realpathSync(folder) !== folder ||
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    stat.uid !== process.getuid?.() ||
    (stat.mode & 0o077) !== 0
  ) {
    throw new Error('Unverified migration recovery directory');
  }
}

function overlaps(a: string, b: string): boolean {
  return a === b || a.startsWith(b + path.sep) || b.startsWith(a + path.sep);
}

/** Fail closed before native restore: no links, special files, foreign paths or huge payload. */
function verifyRestoreListing(output: string, payload: string, snapshot: string) {
  const lines = output.trim().split('\n');
  const head = JSON.parse(lines.shift() ?? '');
  if ((head.struct_type ?? head.message_type) !== 'snapshot' || head.id !== snapshot) {
    throw new Error('Unverified migration restore listing');
  }
  const entries = new Map<string, string>();
  let total = 0;
  let dataFiles = 0;
  let dataDirs = 0;
  let originalId: string | undefined;
  for (const line of lines) {
    const node = JSON.parse(line);
    if (
      (node.struct_type ?? node.message_type) !== 'node' ||
      (node.type !== 'file' && node.type !== 'dir') ||
      typeof node.path !== 'string' ||
      (node.path !== '/' + payload && !node.path.startsWith('/' + payload + '/')) ||
      entries.has(node.path) ||
      entries.size >= 406 ||
      (node.links !== undefined && node.links > 1)
    ) {
      throw new Error('Unexpected migration restore member');
    }
    const member: string = node.path;
    const parts = member.slice(1).split('/');
    const directory = node.type === 'dir';
    let limit = 0;
    if (parts.length === 1) {
      if (!directory) throw new Error('Invalid migration payload directory');
    } else if (parts.length === 2 && parts[1] !== 'data') {
      limit =
        parts[1] === 'source.json'
          ? 3 * 1024 * 1024
          : parts[1] === 'data-manifest.json'
            ? 64 * 1024
            : parts[1] === 'migration.json'
              ? 16384
              : 0;
      if (!limit || directory) throw new Error('Unexpected migration payload metadata');
    } else {
      if (parts[1] !== 'data' || parts.length > 10) {
        throw new Error('Invalid migration data path');
      }
      if (parts.length >= 3) {
        const id = parts[2]!;
        if (!/^node-[a-f0-9]{32}$/.test(id) || (originalId && originalId !== id)) {
          throw new Error('Invalid migration data project identity');
        }
        originalId = id;
      }
      if (parts.length >= 4 && !['db', 'uploads', 'state'].includes(parts[3]!)) {
        throw new Error('Invalid migration data category');
      }
      if (
        parts.slice(4).some((name) => name.length > 120 || !DATA_NAME.test(name)) ||
        (parts.length <= 4 && !directory) ||
        (directory && parts.length > 9)
      ) {
        throw new Error('Invalid migration data entry');
      }
      if (directory) {
        if (parts.length >= 4 && ++dataDirs > 200) throw new Error('Migration directory limit');
      } else {
        if (++dataFiles > 200) throw new Error('Migration file limit');
        limit = 16 * 1024 * 1024;
      }
    }
    if (!directory) {
      if (!Number.isSafeInteger(node.size) || node.size < 0 || node.size > limit) {
        throw new Error('Migration restore file size exceeded');
      }
      total += node.size;
      if (total > 36 * 1024 * 1024) throw new Error('Migration restore size exceeded');
    }
    entries.set(node.path, node.type);
  }
  for (const [member] of entries) {
    if (member !== '/' + payload && entries.get(path.posix.dirname(member)) !== 'dir') {
      throw new Error('Migration restore parent missing');
    }
  }
  const base = '/' + payload;
  if (
    entries.get(base) !== 'dir' ||
    entries.get(base + '/data') !== 'dir' ||
    !originalId ||
    entries.get(base + '/data/' + originalId) !== 'dir' ||
    ['source.json', 'data-manifest.json', 'migration.json'].some(
      (name) => entries.get(base + '/' + name) !== 'file',
    )
  ) {
    throw new Error('Incomplete migration restore listing');
  }
}

/** Recover into a fresh private job, with a new project ID; no live activation or overwrite. */
export async function restoreNodeMigration(options: {
  roots: MigrationRoots;
  archive: string;
  state: string;
  stagingRoot: string;
  approved: boolean;
  run?: Exec;
}) {
  const { roots, archive, state, stagingRoot } = options;
  if (options.approved !== true) throw new Error('Explicit migration recovery approval required');
  privateDirectory(state);
  privateDirectory(stagingRoot);
  const archiveRoot = path.dirname(archive);
  if (
    path.basename(state) !== 'node-restic' ||
    path.basename(stagingRoot) !== 'node-migration-restores' ||
    path.basename(archiveRoot) !== BACKUP_EXPORT_FOLDER ||
    overlaps(stagingRoot, state) ||
    overlaps(stagingRoot, archiveRoot) ||
    overlaps(state, archiveRoot) ||
    Object.values(roots).some(
      (root) =>
        overlaps(path.resolve(root), stagingRoot) ||
        overlaps(path.resolve(root), state) ||
        overlaps(path.resolve(root), archiveRoot),
    )
  ) {
    throw new Error('Unsafe migration recovery scope');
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
  const free = statfsSync(stagingRoot);
  if (free.bavail * free.bsize < RESERVE) throw new Error('Insufficient migration recovery space');
  const run = options.run ?? executeFixed;
  const end = Date.now() + 540000;
  const job = mkdtempSync(path.join(stagingRoot, 'recovered-'));
  const restored = path.join(job, 'restored');
  try {
    const result = await withVerifiedMigrationArchive(archive, stagingRoot, async (repo, proof) => {
      async function restic(args: string[]) {
        const timeout = end - Date.now();
        if (timeout <= 0) throw new Error('Migration recovery time budget exceeded');
        const result = await run(RESTIC, ['--no-cache', '-r', repo, ...args], {
          timeout,
          maxBuffer: 192000,
          outputLimit: 192000,
          env: {
            ...process.env,
            RESTIC_PASSWORD: undefined,
            RESTIC_PASSWORD_COMMAND: undefined,
            RESTIC_REPOSITORY: undefined,
            RESTIC_PASSWORD_FILE: passwordFile,
          },
        });
        if (result.exit !== 0) throw new Error('Migration recovery command failed');
        return result.output;
      }
      const record = snapshotRecord(await restic(['snapshots', '--json']), proof.snapshot);
      const payload = path.basename(record.paths[0] ?? '');
      if (
        record.tree !== proof.tree ||
        record.paths.length !== 1 ||
        !/^migration-[A-Za-z0-9]{6}$/.test(payload)
      ) {
        throw new Error('Migration recovery snapshot scope mismatch');
      }
      verifyRestoreListing(await restic(['ls', '--json', proof.snapshot]), payload, proof.snapshot);
      await restic(['check', '--read-data']);
      await restic(['restore', proof.snapshot, '--target', restored, '--verify']);
      return admitRestoredMigrationPayload(job, path.join(restored, payload));
    });
    rmSync(restored, { recursive: true, force: true });
    return { ...result, restoredTo: job, status: 'staged-not-active' as const };
  } catch (error) {
    rmSync(job, { recursive: true, force: true });
    throw error;
  }
}
