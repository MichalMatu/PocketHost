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
