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
  for (const relative of inventory.directories)
    mkdirSync(path.join(destination, relative), { mode: 0o700 });
  const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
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
  await assertOffline();
  const createdAt = new Date().toISOString();
  const manifest = {
    schema: 1,
    projectId,
    release,
    createdAt,
    directories: inventory.directories,
    files,
    databaseConsistency: 'not-checked',
  };
  writeFileSync(path.join(pending, 'manifest.json'), JSON.stringify(manifest) + '\n', {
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
