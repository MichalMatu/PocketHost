import { createHash, randomUUID } from 'node:crypto';
import {
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statfsSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { executeFixed, type Exec } from './termux-admin.ts';

export const BACKUP_EXPORT_FOLDER = 'PocketHost-Backups';
export const BACKUP_EXPORT_NAME = /^node-backup-[a-f0-9-]{36}-[a-f0-9]{64}\.tar$/;
export const MIGRATION_EXPORT_NAME = /^node-migration-[a-f0-9-]{36}-[a-f0-9]{64}\.tar$/;
const BIN = '/data/data/com.termux/files/usr/bin/';
const ID = /^[a-f0-9]{64}$/;
const MAX_ENTRIES = 25000;
const RESERVE = 64 * 1024 * 1024;

export interface BackupExportReceipt {
  name: string;
  bytes: number;
  sha256: string;
  snapshot: string;
  copiedSnapshot: string;
}

function ownedDirectory(dir: string, create = false): void {
  if (create && !existsSync(dir)) mkdirSync(dir, { mode: 0o700 });
  const stat = lstatSync(dir);
  if (
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    (process.getuid && stat.uid !== process.getuid())
  )
    throw new Error('Unverified backup directory');
}

function inventory(root: string) {
  ownedDirectory(root);
  const files: { relative: string; bytes: number }[] = [];
  let count = 0;
  let bytes = 0;
  function walk(dir: string, relative: string, depth: number) {
    if (depth > 8) throw new Error('Backup repository depth exceeded');
    for (const name of readdirSync(dir).sort()) {
      if (++count > MAX_ENTRIES) throw new Error('Backup repository inventory limit exceeded');
      const target = path.join(dir, name);
      const entry = relative ? relative + '/' + name : name;
      const stat = lstatSync(target);
      if (stat.isSymbolicLink() || (process.getuid && stat.uid !== process.getuid()))
        throw new Error('Unverified backup repository entry');
      if (stat.isDirectory()) walk(target, entry, depth + 1);
      else if (stat.isFile() && stat.nlink === 1) {
        bytes += stat.size;
        if (!Number.isSafeInteger(bytes)) throw new Error('Backup repository size exceeded');
        files.push({ relative: entry, bytes: stat.size });
      } else throw new Error('Unsupported backup repository entry');
    }
  }
  walk(root, '', 0);
  return { files, bytes, count };
}

export async function backupFileSha256(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

export function snapshotRecord(output: string, expectedId?: string) {
  const data: unknown = JSON.parse(output.trim());
  if (!Array.isArray(data) || data.length !== 1) throw new Error('Snapshot not uniquely verified');
  const record = data[0] as Record<string, unknown> | null;
  if (
    !record ||
    typeof record.id !== 'string' ||
    !ID.test(record.id) ||
    (expectedId !== undefined && record.id !== expectedId) ||
    typeof record.tree !== 'string' ||
    !ID.test(record.tree) ||
    !Array.isArray(record.paths) ||
    !record.paths.every((p) => typeof p === 'string')
  )
    throw new Error('Invalid snapshot metadata');
  return { id: record.id, tree: record.tree, paths: record.paths as string[] };
}

type ArchiveMetadata = {
  scope: 'pockethost-node' | 'pockethost-node-migration';
  sourceSnapshot: string;
  copiedSnapshot: string;
  tree: string;
};

/** Package only an already checked encrypted repository, never its plaintext source. */
export async function publishCheckedResticArchive(
  stage: string,
  exportRoot: string,
  metadata: ArchiveMetadata,
  end: number,
  command: (binary: string, args: string[], cwd?: string) => Promise<string>,
) {
  const repository = path.join(stage, 'repo');
  const archive = path.join(stage, 'archive.tar');
  const prefix = metadata.scope === 'pockethost-node' ? 'node-backup-' : 'node-migration-';
  const contents = inventory(repository);
  const entries = [];
  for (const file of contents.files) {
    if (Date.now() >= end) throw new Error('Backup export time budget exceeded');
    entries.push({ ...file, sha256: await backupFileSha256(path.join(repository, file.relative)) });
  }
  writeFileSync(
    path.join(stage, 'manifest.json'),
    JSON.stringify(
      {
        version: 1,
        ...metadata,
        files: entries,
      },
      null,
      2,
    ) + '\n',
    { flag: 'wx', mode: 0o600 },
  );
  // The archive contains only the new encrypted repository and manifest, never the password.
  writeFileSync(archive, '', { flag: 'wx', mode: 0o600 });
  await command('tar', ['-cf', archive, '-C', stage, 'repo', 'manifest.json']);
  await command('tar', ['-df', archive, '-C', stage]);
  const sha256 = await backupFileSha256(archive);
  const before = lstatSync(archive);
  const bytes = before.size;
  if (bytes <= 0 || Date.now() >= end) throw new Error('Incomplete backup archive');
  ownedDirectory(exportRoot, true);
  if ((lstatSync(exportRoot).mode & 0o077) !== 0)
    throw new Error('Backup export directory must be private');
  const name = prefix + randomUUID() + '-' + sha256 + '.tar';
  const published = path.join(exportRoot, name);
  // Android denies hard links. Native mv must neither overwrite nor fall back to copying.
  // GNU mv can return success for a skipped collision: attest the actual moved inode.
  await command('mv', ['--no-clobber', '--no-target-directory', '--no-copy', archive, published]);
  if (existsSync(archive)) throw new Error('Backup archive publication refused');
  const after = lstatSync(published);
  if (
    !after.isFile() ||
    after.isSymbolicLink() ||
    before.dev !== after.dev ||
    before.ino !== after.ino ||
    before.size !== after.size ||
    before.mode !== after.mode ||
    after.nlink !== 1
  )
    throw new Error('Backup archive publication unverified');
  return { name, bytes, sha256 };
}

/** Copies one immutable, already-existing Node snapshot; never creates a source snapshot. */
export async function exportNodeResticSnapshot(options: {
  repository: string;
  passwordFile: string;
  exportRoot: string;
  snapshot: string;
  sourceRoot: string;
  run?: Exec;
  freeBytes?: (dir: string) => number;
}): Promise<BackupExportReceipt> {
  const { repository, passwordFile, exportRoot, snapshot, sourceRoot } = options;
  if (!ID.test(snapshot)) throw new RangeError('Invalid backup snapshot');
  const run = options.run ?? executeFixed;
  const state = path.dirname(repository);
  ownedDirectory(state);
  ownedDirectory(path.dirname(exportRoot));
  if (
    path.basename(repository) !== 'repo' ||
    passwordFile !== path.join(state, 'password') ||
    path.basename(exportRoot) !== BACKUP_EXPORT_FOLDER ||
    path.relative(state, exportRoot).split(path.sep)[0] !== '..' ||
    path.relative(exportRoot, state).split(path.sep)[0] !== '..'
  )
    throw new Error('Unsafe backup export scope');
  const key = lstatSync(passwordFile);
  if (
    !key.isFile() ||
    key.isSymbolicLink() ||
    key.nlink !== 1 ||
    (key.mode & 0o077) !== 0 ||
    (process.getuid && key.uid !== process.getuid())
  )
    throw new Error('Unverified recovery key');
  const source = inventory(repository);
  if (source.files.some((file) => file.relative.startsWith('locks/')))
    throw new Error('Restic repository busy');
  if (!source.files.some((file) => file.relative === 'config'))
    throw new Error('Repository not initialized');
  const free =
    options.freeBytes ??
    ((dir) => {
      const stat = statfsSync(dir);
      return stat.bavail * stat.bsize;
    });
  const needed = source.bytes * 2 + source.count * 4096 + RESERVE;
  if (
    !Number.isSafeInteger(needed) ||
    free(state) < needed ||
    free(path.dirname(exportRoot)) < needed
  )
    throw new Error('Insufficient backup export space');
  const stageRoot = path.join(state, 'export-staging');
  ownedDirectory(stageRoot, true);
  const stage = mkdtempSync(path.join(stageRoot, 'job-'));
  const dest = path.join(stage, 'repo');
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
    if (timeout <= 0) throw new Error('Backup export time budget exceeded');
    const result = await run(BIN + binary, args, {
      timeout,
      maxBuffer: 192000,
      outputLimit: 170000,
      env,
      ...(cwd === undefined ? {} : { cwd }),
    });
    if (result.exit !== 0) throw new Error('Backup export command failed');
    return result.output;
  }
  const restic = (repo: string, args: string[]) => command('restic', ['-r', repo, ...args]);
  try {
    const original = snapshotRecord(
      await restic(repository, ['snapshots', '--json', snapshot]),
      snapshot,
    );
    if (original.paths.length !== 1 || original.paths[0] !== sourceRoot)
      throw new Error('Snapshot is outside Node backup scope');
    await restic(dest, ['init']);
    // Restic holds its own repository locks during copy, preventing concurrent prune.
    await restic(dest, [
      'copy',
      '--from-repo',
      repository,
      '--from-password-file',
      passwordFile,
      snapshot,
    ]);
    const copied = snapshotRecord(await restic(dest, ['snapshots', '--json']));
    if (copied.tree !== original.tree || copied.paths.join('\0') !== original.paths.join('\0'))
      throw new Error('Copied snapshot mismatch');
    await restic(dest, ['check', '--read-data']);
    const receipt = await publishCheckedResticArchive(
      stage,
      exportRoot,
      {
        scope: 'pockethost-node',
        sourceSnapshot: original.id,
        copiedSnapshot: copied.id,
        tree: copied.tree,
      },
      end,
      command,
    );
    return { ...receipt, snapshot: original.id, copiedSnapshot: copied.id };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
