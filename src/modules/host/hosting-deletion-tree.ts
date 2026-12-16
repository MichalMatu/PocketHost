import path from 'node:path';
import type { createHash } from 'node:crypto';
import { lstatSync, opendirSync, readlinkSync, rmdirSync, unlinkSync, type Stats } from 'node:fs';
import { absent, checkedDirectory } from './node-runit-storage.ts';

const MAX_ENTRIES = 60000;
const MAX_DEPTH = 32;
const MAX_MS = 5000;

function hasControlCharacter(value: string) {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
}

export function privateRoot(folder: string) {
  checkedDirectory(folder);
  const proof = lstatSync(folder);
  if ((proof.mode & 0o077) !== 0) throw new Error('Untrusted archive deletion root');
  return proof;
}

export function distinctRoots(roots: string[]) {
  for (const [i, root] of roots.entries()) {
    if (!path.isAbsolute(root) || path.normalize(root) !== root)
      throw new Error('Noncanonical archive deletion root');
    for (const other of roots.slice(i + 1)) {
      if (root === other || root.startsWith(other + path.sep) || other.startsWith(root + path.sep))
        throw new Error('Overlapping archive deletion roots');
    }
  }
}

export type ProofEntry = { absolute: string; stat: Stats; link?: string };
export type Scope = { label: string; folder: string };

// Admit links only below verified release dependency directories, never their targets.
function generatedLink(
  kind: 'node' | 'python',
  label: string,
  layout: 'draft' | 'provisioned',
  relative: string,
) {
  if (label === 'release') {
    const dependency = kind === 'node' ? 'node_modules' : 'venv';
    return relative.startsWith(dependency + '/');
  }
  if (label !== 'project' && label !== 'archive') return false;
  const wrapped = label === 'archive' && (kind === 'node' || layout === 'provisioned');
  const name =
    wrapped && relative.startsWith('project/') ? relative.slice(8) : wrapped ? '' : relative;
  const dependency = kind === 'node' ? 'node_modules' : 'venv';
  return new RegExp('^releases/r-[a-f0-9]{32}/' + dependency + '/.+$').test(name);
}

export function scanDeletionScopes(
  scopes: Scope[],
  kind: 'node' | 'python',
  layout: 'draft' | 'provisioned',
  hash: ReturnType<typeof createHash>,
) {
  const started = performance.now();
  let count = 0;
  let bytes = 0;
  const proofEntries: ProofEntry[] = [];
  const reports = scopes.map(({ label, folder }) => {
    const device = privateRoot(folder).dev;
    const beforeCount = count;
    const beforeBytes = bytes;
    const visit = (absolute: string, relative: string, depth: number) => {
      if (++count > MAX_ENTRIES || depth > MAX_DEPTH || performance.now() - started > MAX_MS)
        throw new Error('Archive deletion inventory budget exceeded');
      const stat = lstatSync(absolute);
      if (stat.uid !== process.getuid?.() || stat.dev !== device)
        throw new Error('Foreign archive deletion entry');
      if (stat.isSymbolicLink()) {
        if (!generatedLink(kind, label, layout, relative) || stat.nlink !== 1)
          throw new Error('Foreign or linked archive deletion entry');
        const link = readlinkSync(absolute);
        if (!link || Buffer.byteLength(link) > 4096 || hasControlCharacter(link))
          throw new Error('Unsafe generated dependency link');
        proofEntries.push({ absolute, stat, link });
        hash.update(
          JSON.stringify([
            label,
            relative,
            stat.dev,
            stat.ino,
            stat.mode,
            stat.nlink,
            stat.size,
            stat.mtimeMs,
            stat.ctimeMs,
            link,
          ]),
        );
        return;
      }
      const fifo =
        layout === 'provisioned' &&
        label === 'archive' &&
        /^unit\/(?:log\/)?supervise\/(?:ok|control)$/.test(relative) &&
        stat.isFIFO();
      if (stat.isDirectory()) {
        checkedDirectory(absolute);
        if ((stat.mode & 0o022) !== 0) throw new Error('Unsafe archive deletion directory');
      } else {
        if ((!stat.isFile() && !fifo) || stat.nlink !== 1 || (stat.mode & 0o022) !== 0)
          throw new Error('Unsafe or linked archive deletion file');
        if (stat.isFile()) bytes += stat.size;
      }
      proofEntries.push({ absolute, stat });
      hash.update(
        JSON.stringify([
          label,
          relative,
          stat.dev,
          stat.ino,
          stat.mode,
          stat.nlink,
          stat.size,
          stat.mtimeMs,
          stat.ctimeMs,
        ]),
      );
      if (!stat.isDirectory()) return;
      const handle = opendirSync(absolute);
      const names: string[] = [];
      try {
        for (let item = handle.readSync(); item; item = handle.readSync()) {
          if (names.length + count >= MAX_ENTRIES || performance.now() - started > MAX_MS)
            throw new Error('Archive deletion inventory budget exceeded');
          if (hasControlCharacter(item.name)) throw new Error('Unsafe archive deletion filename');
          names.push(item.name);
        }
      } finally {
        handle.closeSync();
      }
      for (const name of names.sort())
        visit(path.join(absolute, name), relative ? relative + '/' + name : name, depth + 1);
      const after = lstatSync(absolute);
      if (
        after.dev !== stat.dev ||
        after.ino !== stat.ino ||
        after.mtimeMs !== stat.mtimeMs ||
        after.ctimeMs !== stat.ctimeMs
      )
        throw new Error('Archive deletion inventory changed');
    };
    visit(folder, '', 0);
    return { scope: label, entries: count - beforeCount, bytes: bytes - beforeBytes };
  });
  return { proofEntries, reports, count, bytes };
}

export function removeReviewedEntry(absolute: string, before: Stats, link?: string) {
  checkedDirectory(path.dirname(absolute));
  const now = lstatSync(absolute);
  if (
    now.uid !== before.uid ||
    now.dev !== before.dev ||
    now.ino !== before.ino ||
    now.mode !== before.mode ||
    now.isSymbolicLink() !== (link !== undefined)
  )
    throw new Error('Archive deletion identity changed; reconciliation required');
  if (link !== undefined) {
    if (
      now.nlink !== 1 ||
      now.size !== before.size ||
      now.mtimeMs !== before.mtimeMs ||
      now.ctimeMs !== before.ctimeMs ||
      readlinkSync(absolute) !== link
    )
      throw new Error('Generated dependency link changed; reconciliation required');
    // Unlink only the reviewed directory entry, never its target.
    unlinkSync(absolute);
  } else if (before.isDirectory()) {
    // Child removal changes directory timestamps and link counts. rmdir
    // refuses unexpected remaining entries; never recursively sweep them.
    checkedDirectory(absolute);
    rmdirSync(absolute);
  } else {
    if (
      now.nlink !== 1 ||
      now.size !== before.size ||
      now.mtimeMs !== before.mtimeMs ||
      now.ctimeMs !== before.ctimeMs
    )
      throw new Error('Archive deletion file changed; reconciliation required');
    unlinkSync(absolute);
  }
  if (!absent(absolute)) throw new Error('Archive deletion readback unconfirmed');
}
