import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { absent, checkedDirectory } from './node-runit-storage.ts';
import { inspectPythonProjectData } from './python-project-data.ts';
import type { PythonReleaseLaunchSpec } from './python-release-launcher.ts';

const MAX_BYTES = 32 * 1024 * 1024;
const MAX_FILE_BYTES = 16 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 1024 * 1024;
const SNAPSHOT = /^snapshot-[a-f0-9]{32}$/;

interface SnapshotManifest {
  schema: 1;
  projectId: string;
  release: string;
  createdAt: string;
  directories: string[];
  files: { path: string; bytes: number; sha256: string }[];
  databaseConsistency: 'not-checked';
}

function hash(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function ownedDirectory(folder: string): void {
  checkedDirectory(folder);
  if ((lstatSync(folder).mode & 0o077) !== 0)
    throw new Error('Expected private Python snapshot directory');
}

function readOwnedFile(filename: string, size: number): Buffer {
  const parent = path.dirname(filename);
  checkedDirectory(parent);
  const before = lstatSync(filename);
  if (
    !before.isFile() ||
    before.nlink !== 1 ||
    before.uid !== process.getuid?.() ||
    before.size !== size ||
    size > MAX_FILE_BYTES
  )
    throw new Error('Unverified Python snapshot file');
  const same = (stat: NonNullable<ReturnType<typeof lstatSync>>) =>
    stat.isFile() &&
    stat.dev === before.dev &&
    stat.ino === before.ino &&
    stat.uid === before.uid &&
    stat.nlink === 1 &&
    stat.size === before.size &&
    stat.mtimeMs === before.mtimeMs &&
    stat.ctimeMs === before.ctimeMs;
  const fd = openSync(filename, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    if (!same(fstatSync(fd))) throw new Error('Python snapshot file changed');
    const bytes = readFileSync(fd);
    if (bytes.length !== size || !same(fstatSync(fd)) || !same(lstatSync(filename)))
      throw new Error('Python snapshot file changed');
    return bytes;
  } finally {
    closeSync(fd);
  }
}

/** Copy only the already reviewed data scope, including SQLite sidecars.
 * Caller owns offline lifecycle admission and the fresh detached destination. */
export function stageOfflinePythonData(
  spec: PythonReleaseLaunchSpec,
  directories: readonly string[],
  destination: string,
) {
  ownedDirectory(destination);
  if (readdirSync(destination).length !== 0)
    throw new Error('Python data staging must be empty');
  const inventory = inspectPythonProjectData(spec, directories);
  if (
    inventory.totalBytes > MAX_BYTES ||
    inventory.files.some((file) => file.bytes > MAX_FILE_BYTES)
  )
    throw new RangeError('Python snapshot size budget exceeded');
  for (const relative of inventory.directories)
    mkdirSync(path.join(destination, relative), { mode: 0o700 });
  const sha = hash;
  const files = inventory.files.map((file) => {
    const bytes = readOwnedFile(path.join(spec.dataRoot, file.path), file.bytes);
    const target = path.join(destination, file.path);
    writeFileSync(target, bytes, { flag: 'wx', mode: 0o600, flush: true });
    const sha256 = sha(bytes);
    if (sha(readOwnedFile(target, file.bytes)) !== sha256)
      throw new Error('Detached Python snapshot differs from source');
    return { ...file, sha256 };
  });
  const second = inspectPythonProjectData(spec, directories);
  if (JSON.stringify(second) !== JSON.stringify(inventory))
    throw new Error('Python data inventory changed during snapshot');
  for (const file of files) {
    if (sha(readOwnedFile(path.join(spec.dataRoot, file.path), file.bytes)) !== file.sha256)
      throw new Error('Python data changed during snapshot');
  }
  return { inventory, files };
}

/** Internal byte-level capture. The runtime adapter holds its ownership locks
 * and reattests stopped state before publication. No live SQLite query, restore,
 * process action or claim of database consistency.
 */
export async function capturePythonDataSnapshot(
  spec: PythonReleaseLaunchSpec,
  directories: readonly string[],
  projectId: string,
  release: string,
  snapshotRoot: string,
  assertOffline: () => Promise<void>,
) {
  if (
    !/^python-[a-f0-9]{32}$/.test(projectId) ||
    !/^r-[a-f0-9]{32}$/.test(release) ||
    !path.isAbsolute(snapshotRoot) ||
    path.normalize(snapshotRoot) !== snapshotRoot
  )
    throw new Error('Invalid Python snapshot identity');
  const projectRoot = path.dirname(path.dirname(spec.dataRoot));
  if (
    snapshotRoot === projectRoot ||
    snapshotRoot.startsWith(projectRoot + '/') ||
    projectRoot.startsWith(snapshotRoot + '/')
  )
    throw new Error('Python snapshot storage must be independent');
  await assertOffline();
  const inventory = inspectPythonProjectData(spec, directories);
  if (
    inventory.totalBytes > MAX_BYTES ||
    inventory.files.some((file) => file.bytes > MAX_FILE_BYTES)
  )
    throw new RangeError('Python snapshot size budget exceeded');
  if (absent(snapshotRoot)) {
    ownedDirectory(path.dirname(snapshotRoot));
    mkdirSync(snapshotRoot, { mode: 0o700 });
  }
  ownedDirectory(snapshotRoot);
  if (readdirSync(snapshotRoot).length >= 64)
    throw new RangeError('Python snapshot storage limit reached');
  const id = 'snapshot-' + randomUUID().replaceAll('-', '');
  const pending = path.join(snapshotRoot, '.pending-' + id);
  const destination = path.join(pending, 'data');
  mkdirSync(pending, { mode: 0o700 });
  mkdirSync(destination, { mode: 0o700 });
  const { inventory: captured, files } = stageOfflinePythonData(spec, directories, destination);
  if (JSON.stringify(captured) !== JSON.stringify(inventory))
    throw new Error('Python data inventory changed before snapshot');
  await assertOffline();
  const createdAt = new Date().toISOString();
  const manifest: SnapshotManifest = {
    schema: 1,
    projectId,
    release,
    createdAt,
    directories: inventory.directories,
    files,
    databaseConsistency: 'not-checked',
  };
  const serialized = JSON.stringify(manifest) + '\n';
  if (Buffer.byteLength(serialized) > MAX_MANIFEST_BYTES)
    throw new RangeError('Python snapshot manifest budget exceeded');
  writeFileSync(path.join(pending, 'manifest.json'), serialized, {
    flag: 'wx',
    mode: 0o600,
    flush: true,
  });
  renameSync(pending, path.join(snapshotRoot, id));
  return {
    snapshot: id,
    projectId,
    release,
    createdAt,
    files: files.length,
    bytes: inventory.totalBytes,
    integrity: 'byte-verified' as const,
    databaseConsistency: 'not-checked' as const,
  };
}

function relativePath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.split('/').length <= 9 &&
    value
      .split('/')
      .every((part) => /^[\p{L}\p{N}._-]{1,160}$/u.test(part) && part !== '.' && part !== '..')
  );
}

function manifestAt(root: string, snapshot: string): SnapshotManifest {
  if (!SNAPSHOT.test(snapshot)) throw new RangeError('Invalid Python snapshot ID');
  ownedDirectory(root);
  const folder = path.join(root, snapshot);
  ownedDirectory(folder);
  if (readdirSync(folder).sort().join(',') !== 'data,manifest.json')
    throw new Error('Unverified Python snapshot structure');
  const filename = path.join(folder, 'manifest.json');
  const stat = lstatSync(filename);
  if (stat.size > MAX_MANIFEST_BYTES || (stat.mode & 0o077) !== 0)
    throw new Error('Unverified Python snapshot manifest');
  const manifest = JSON.parse(readOwnedFile(filename, stat.size).toString()) as SnapshotManifest;
  if (
    !manifest ||
    manifest.schema !== 1 ||
    !/^python-[a-f0-9]{32}$/.test(manifest.projectId) ||
    !/^r-[a-f0-9]{32}$/.test(manifest.release) ||
    typeof manifest.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(manifest.createdAt)) ||
    manifest.databaseConsistency !== 'not-checked' ||
    !Array.isArray(manifest.directories) ||
    !Array.isArray(manifest.files) ||
    manifest.directories.length + manifest.files.length > 400
  )
    throw new Error('Unverified Python snapshot metadata');
  const dirs = new Set<string>();
  const entries = new Set<string>();
  const parentKnown = (name: string) =>
    !name.includes('/') || dirs.has(name.slice(0, name.lastIndexOf('/')));
  for (const name of manifest.directories) {
    if (!relativePath(name) || entries.has(name) || !parentKnown(name))
      throw new Error('Unverified Python snapshot directory');
    dirs.add(name);
    entries.add(name);
  }
  let bytes = 0;
  for (const file of manifest.files) {
    if (
      !file ||
      !relativePath(file.path) ||
      entries.has(file.path) ||
      !parentKnown(file.path) ||
      !Number.isSafeInteger(file.bytes) ||
      file.bytes < 0 ||
      file.bytes > MAX_FILE_BYTES ||
      typeof file.sha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(file.sha256)
    )
      throw new Error('Unverified Python snapshot file metadata');
    entries.add(file.path);
    bytes += file.bytes;
    if (bytes > MAX_BYTES) throw new RangeError('Python snapshot budget exceeded');
  }
  return manifest;
}

function summary(snapshot: string, manifest: SnapshotManifest) {
  return {
    snapshot,
    projectId: manifest.projectId,
    release: manifest.release,
    createdAt: manifest.createdAt,
    files: manifest.files.length,
    bytes: manifest.files.reduce((sum, file) => sum + file.bytes, 0),
    databaseConsistency: manifest.databaseConsistency,
  };
}

function verifyTree(root: string, manifest: SnapshotManifest, copyTo?: string): void {
  const folders = new Set(manifest.directories);
  const files = new Map(manifest.files.map((file) => [file.path, file]));
  const walk = (relative: string): void => {
    const folder = path.join(root, relative);
    ownedDirectory(folder);
    for (const name of readdirSync(folder).sort()) {
      const entry = relative ? relative + '/' + name : name;
      const filename = path.join(root, entry);
      if (folders.delete(entry)) {
        ownedDirectory(filename);
        if (copyTo) mkdirSync(path.join(copyTo, entry), { mode: 0o700 });
        walk(entry);
        continue;
      }
      const file = files.get(entry);
      if (!file || (lstatSync(filename).mode & 0o077) !== 0)
        throw new Error('Unexpected Python snapshot entry');
      const bytes = readOwnedFile(filename, file.bytes);
      if (hash(bytes) !== file.sha256) throw new Error('Python snapshot digest mismatch');
      if (copyTo)
        writeFileSync(path.join(copyTo, entry), bytes, { flag: 'wx', mode: 0o600, flush: true });
      files.delete(entry);
    }
  };
  walk('');
  if (folders.size || files.size) throw new Error('Python snapshot entry missing');
}

/** Metadata-only listing; a detached archive remains visible even if live data is lost. */
export function listPythonDataSnapshots(root: string, projectId: string) {
  if (absent(root)) return [];
  ownedDirectory(root);
  const names = readdirSync(root);
  if (names.length > 64) throw new RangeError('Python snapshot inventory limit exceeded');
  return names
    .filter((name) => {
      ownedDirectory(path.join(root, name));
      if (name === 'restores' || /^\.pending-snapshot-[a-f0-9]{32}$/.test(name)) return false;
      if (!SNAPSHOT.test(name)) throw new Error('Unexpected Python snapshot inventory entry');
      return true;
    })
    .map((name) => ({ name, manifest: manifestAt(root, name) }))
    .filter(({ manifest }) => manifest.projectId === projectId)
    .map(({ name, manifest }) => ({
      ...summary(name, manifest),
      integrity: 'not-checked' as const,
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function verifyPythonDataSnapshot(root: string, projectId: string, snapshot: string) {
  const manifest = manifestAt(root, snapshot);
  if (manifest.projectId !== projectId)
    throw new Error('Python snapshot belongs to another project');
  verifyTree(path.join(root, snapshot, 'data'), manifest);
  return { ...summary(snapshot, manifest), integrity: 'byte-verified' as const };
}

/** Staging only. No path supplied by the caller and no write to live data. */
export function stagePythonDataSnapshot(
  root: string,
  projectId: string,
  snapshot: string,
  approved: boolean,
) {
  if (approved !== true) throw new Error('Python snapshot staging not approved');
  const manifest = manifestAt(root, snapshot);
  if (manifest.projectId !== projectId)
    throw new Error('Python snapshot belongs to another project');
  const restores = path.join(root, 'restores');
  if (absent(restores)) mkdirSync(restores, { mode: 0o700 });
  ownedDirectory(restores);
  if (readdirSync(restores).length >= 16) throw new RangeError('Python staging limit reached');
  const staging = 'restore-' + randomUUID().replaceAll('-', '');
  const pending = path.join(restores, '.pending-' + staging);
  mkdirSync(pending, { mode: 0o700 });
  verifyTree(path.join(root, snapshot, 'data'), manifest, pending);
  verifyTree(pending, manifest);
  renameSync(pending, path.join(restores, staging));
  return {
    ...summary(snapshot, manifest),
    staging,
    integrity: 'byte-verified' as const,
    restoredLive: false as const,
  };
}
