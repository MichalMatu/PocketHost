import { lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { absent, checkedDirectory } from './node-runit-storage.ts';
import type { PythonReleaseLaunchSpec } from './python-release-launcher.ts';

function privateDirectory(folder: string): void {
  checkedDirectory(folder);
  if ((lstatSync(folder).mode & 0o077) !== 0)
    throw new Error('Expected private Python data directory');
}

/** Explicit directory selection, plus the parent of each mapped SQLite file.
 * Nested PRoot source binds require empty, type-matched mount placeholders.
 * Never overwrite existing data or silently remove a former source mount.
 */
export function preparePythonProjectData(
  spec: PythonReleaseLaunchSpec,
  directories: readonly string[],
): void {
  privateDirectory(spec.dataRoot);
  checkedDirectory(spec.sourceRoot);
  if (
    !Array.isArray(directories) ||
    directories.length > 32 ||
    new Set(directories).size !== directories.length ||
    directories.some(
      (name) =>
        typeof name !== 'string' ||
        name.length > 512 ||
        name
          .split('/')
          .some((part) => !/^[A-Za-z0-9._-]+$/.test(part) || part === '.' || part === '..'),
    )
  )
    throw new Error('Invalid reviewed Python data directories');
  const fixed = spec.data.layout === 'persistent-working-root';
  const mounts = new Set(fixed ? spec.sourceEntries : []);
  const paths = [...directories];
  if (spec.data.layout === 'environment') {
    for (const binding of spec.data.bindings) {
      if (binding.format === 'sqlite-url') {
        const parent = path.posix.dirname(binding.path);
        if (parent !== '.') paths.push(parent);
      }
    }
  } else {
    for (const entry of spec.data.paths) {
      const parent = path.posix.dirname(entry);
      if (parent !== '.') paths.push(parent);
    }
  }
  if (paths.some((name) => mounts.has(name.split('/')[0]!)))
    throw new Error('Python data directory overlaps source mount');
  const ensure = (name: string): void => {
    let dir = spec.dataRoot;
    for (const part of name.split('/')) {
      if (!/^[A-Za-z0-9._-]+$/.test(part) || part === '.' || part === '..')
        throw new Error('Invalid owned Python data path');
      dir = path.join(dir, part);
      if (absent(dir)) mkdirSync(dir, { mode: 0o700 });
      privateDirectory(dir);
    }
  };
  for (const name of [...new Set(paths)].sort()) ensure(name);
  if (!fixed) return;
  for (const name of spec.sourceEntries) {
    if (!/^[A-Za-z0-9._-]+$/.test(name) || name === '.' || name === '..')
      throw new Error('Invalid Python source mount name');
    const original = lstatSync(path.join(spec.sourceRoot, name));
    const target = path.join(spec.dataRoot, name);
    if (!original.isDirectory() && !original.isFile())
      throw new Error('Unsupported Python source mount');
    if (original.isDirectory()) {
      if (absent(target)) mkdirSync(target, { mode: 0o700 });
      privateDirectory(target);
      if (readdirSync(target).length !== 0)
        throw new Error('Existing Python data conflicts with source mount');
    } else {
      if (absent(target)) writeFileSync(target, '', { flag: 'wx', mode: 0o600 });
      const stat = lstatSync(target);
      if (
        !stat.isFile() ||
        stat.nlink !== 1 ||
        stat.uid !== process.getuid?.() ||
        (stat.mode & 0o077) !== 0 ||
        stat.size !== 0
      )
        throw new Error('Existing Python data conflicts with source mount');
    }
  }
}

/** Read-only offline data inventory. Source mount placeholders are not data.
 * Unknown entries are refused rather than silently omitted from a future backup.
 */
export function inspectPythonProjectData(
  spec: PythonReleaseLaunchSpec,
  directories: readonly string[],
) {
  privateDirectory(spec.dataRoot);
  checkedDirectory(spec.sourceRoot);
  const declared = [
    ...directories,
    ...(spec.data.layout === 'environment'
      ? spec.data.bindings.map((binding) => binding.path)
      : spec.data.paths),
  ];
  if (
    declared.length > 64 ||
    declared.some(
      (name) =>
        typeof name !== 'string' ||
        name.length > 512 ||
        name
          .split('/')
          .some((part) => !/^[A-Za-z0-9._-]+$/.test(part) || part === '.' || part === '..'),
    )
  )
    throw new Error('Invalid reviewed Python data scope');
  const scope = new Set(declared);
  const sidecars = new Set(
    declared.flatMap((name) => ['-wal', '-shm', '-journal'].map((suffix) => name + suffix)),
  );
  const mounts = new Set(
    spec.data.layout === 'persistent-working-root' ? spec.sourceEntries : [],
  );
  if (declared.some((name) => mounts.has(name.split('/')[0]!)))
    throw new Error('Python data scope overlaps source mount');
  const files: { path: string; bytes: number }[] = [];
  const folders: string[] = [];
  let totalBytes = 0;
  const visit = (relative: string, depth: number): void => {
    if (depth > 8) throw new RangeError('Python data inventory depth exceeded');
    const folder = path.join(spec.dataRoot, relative);
    checkedDirectory(folder);
    for (const name of readdirSync(folder).sort()) {
      if (!/^[\p{L}\p{N}._-]{1,160}$/u.test(name) || name === '.' || name === '..')
        throw new Error('Unsupported Python data entry');
      const entry = relative ? relative + '/' + name : name;
      const absolute = path.join(folder, name);
      const stat = lstatSync(absolute);
      if (stat.uid !== process.getuid?.() || (!stat.isDirectory() && !stat.isFile()))
        throw new Error('Unverified Python data entry');
      if (!relative && mounts.has(name)) {
        const original = lstatSync(path.join(spec.sourceRoot, name));
        if (original.isDirectory() && stat.isDirectory()) {
          checkedDirectory(absolute);
          if (readdirSync(absolute).length === 0) continue;
        } else if (original.isFile() && stat.isFile() && stat.nlink === 1 && stat.size === 0) {
          continue;
        }
        throw new Error('Python source mount placeholder is not empty');
      }
      const selected = [...scope].some(
        (root) => entry === root || entry.startsWith(root + '/'),
      );
      const ancestor = [...scope].some((root) => root.startsWith(entry + '/'));
      if (!selected && !sidecars.has(entry) && !(ancestor && stat.isDirectory()))
        throw new Error('Unreviewed Python data entry');
      if (folders.length + files.length >= 400)
        throw new RangeError('Python data inventory entry limit exceeded');
      if (stat.isDirectory()) {
        folders.push(entry);
        visit(entry, depth + 1);
      } else {
        if (stat.nlink !== 1) throw new Error('Unverified Python data file');
        totalBytes += stat.size;
        if (!Number.isSafeInteger(totalBytes)) throw new RangeError('Python data size exceeded');
        files.push({ path: entry, bytes: stat.size });
      }
    }
  };
  visit('', 0);
  return { files, directories: folders, totalBytes };
}
