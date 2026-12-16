import { createHash } from 'node:crypto';
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statfsSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { absent, privateText } from './node-runit-storage.ts';
import { privateRoot } from './hosting-deletion-tree.ts';
import { acquireStandaloneLifecycleLock } from './termux-file-attestation.ts';
import { ResticWorkspaceAdmin } from './termux-restic-admin.ts';
import { executeFixed, type Exec } from './termux-admin.ts';

const ID = /^(site|node|python)-[a-f0-9]{32}$/;
const RELEASE = /^r-[a-f0-9]{32}$/;
const MAX_BYTES = 160 * 1024 * 1024;
const MAX_FILE = 16 * 1024 * 1024;
const MAX_ENTRIES = 4000;
const MAX_MANIFEST = 1024 * 1024;

export const projectBackupState = () =>
  path.join(os.homedir(), '.local/state/pockethost/project-restic');

type Capture = {
  name: string;
  layout: 'active' | 'archived';
  releases: string[];
  databaseConsistency: 'not-applicable' | 'not-checked' | 'standalone-images-checked';
};

function metadata(id: string, value: Capture) {
  const match = ID.exec(id);
  if (
    !match ||
    typeof value.name !== 'string' ||
    value.name.length < 2 ||
    value.name.length > 60 ||
    !['active', 'archived'].includes(value.layout) ||
    !Array.isArray(value.releases) ||
    value.releases.length > (match[1] === 'site' ? 16 : 12) ||
    value.releases.some((release) => typeof release !== 'string' || !RELEASE.test(release)) ||
    new Set(value.releases).size !== value.releases.length ||
    !['not-applicable', 'not-checked', 'standalone-images-checked'].includes(
      value.databaseConsistency,
    )
  )
    throw new Error('Invalid project backup metadata');
  return {
    schema: 1 as const,
    projectId: id,
    kind: match[1] === 'site' ? 'static' : match[1],
    scope: 'full-project' as const,
    name: value.name,
    layout: value.layout,
    releases: [...value.releases].sort(),
    databaseConsistency: value.databaseConsistency,
  };
}

function inventory(root: string) {
  const device = privateRoot(root).dev;
  const directories: string[] = [];
  const files: { path: string; bytes: number; sha256: string }[] = [];
  let bytes = 0;
  function walk(folder: string, relative: string, depth: number) {
    if (depth > 16 || privateRoot(folder).dev !== device)
      throw new Error('Unsafe project backup directory');
    for (const name of readdirSync(folder).sort()) {
      if (!relative && name === 'manifest.json') continue;
      if (/[\x00-\x1f\x7f]/.test(name) || directories.length + files.length >= MAX_ENTRIES)
        throw new Error('Project backup inventory limit');
      const entry = relative ? relative + '/' + name : name;
      const filename = path.join(folder, name);
      const stat = lstatSync(filename);
      if (stat.uid !== process.getuid?.() || stat.dev !== device || (stat.mode & 0o077) !== 0)
        throw new Error('Unsafe project backup entry');
      if (stat.isDirectory()) {
        directories.push(entry);
        walk(filename, entry, depth + 1);
      } else {
        if (
          !stat.isFile() ||
          stat.nlink !== 1 ||
          stat.size > MAX_FILE ||
          bytes + stat.size > MAX_BYTES
        )
          throw new Error('Project backup file budget exceeded');
        const data = readFileSync(filename);
        const after = lstatSync(filename);
        if (
          data.length !== stat.size ||
          after.ino !== stat.ino ||
          after.dev !== stat.dev ||
          after.mtimeMs !== stat.mtimeMs ||
          after.ctimeMs !== stat.ctimeMs
        )
          throw new Error('Project backup file changed');
        bytes += data.length;
        files.push({
          path: entry,
          bytes: data.length,
          sha256: createHash('sha256').update(data).digest('hex'),
        });
      }
    }
  }
  walk(root, '', 0);
  const roots = directories.filter((name) => !name.includes('/'));
  if (!roots.includes('project') || roots.some((name) => name !== 'project' && name !== 'data'))
    throw new Error('Invalid project backup payload');
  if (files.some((file) => !file.path.includes('/')))
    throw new Error('Unexpected project backup payload file');
  return { directories, files, bytes };
}

/** Internal adapter: capture into a private, fixed detached payload, never a live restore. */
export async function createProjectBackup(options: {
  id: string;
  state?: string;
  approved: boolean;
  capture: (payload: string) => Capture | Promise<Capture>;
  run?: Exec;
}) {
  const { id, approved, capture } = options;
  const state = options.state ?? projectBackupState();
  const run = options.run ?? executeFixed;
  if (approved !== true) throw new Error('Explicit project backup approval required');
  const restic = ResticWorkspaceAdmin.project(id, state);
  const unlock = acquireStandaloneLifecycleLock(path.join(state, 'repo'));
  try {
    const configuration = restic.inspectConfiguration();
    if (configuration === 'unknown')
      throw new Error('Project backup repository requires reconciliation');
    const before = configuration === 'configured' ? await restic.snapshots(run) : [];
    const storage = statfsSync(state);
    if (storage.bavail * storage.bsize < MAX_BYTES * 2)
      throw new Error('Insufficient project backup staging space');
    const parent = path.join(state, 'payloads');
    if (absent(parent)) mkdirSync(parent, { mode: 0o700 });
    privateRoot(parent);
    const payload = path.join(parent, id);
    mkdirSync(payload, { mode: 0o700 });
    const owned = privateRoot(payload);
    try {
      const details = metadata(id, await capture(payload));
      const tree = inventory(payload);
      const manifest = { ...details, ...tree };
      const serialized = JSON.stringify(manifest) + '\n';
      if (Buffer.byteLength(serialized) > MAX_MANIFEST)
        throw new Error('Project manifest budget exceeded');
      writeFileSync(path.join(payload, 'manifest.json'), serialized, { mode: 0o600, flag: 'wx' });
      await restic.backup(run);
      const snapshots = await restic.snapshots(run);
      const created = snapshots.filter((item) => !before.some((old) => old.id === item.id));
      if (created.length !== 1)
        throw new Error('Project backup receipt unconfirmed; refresh inventory');
      return { snapshot: created[0]!.id, projectId: id, scope: details.scope, bytes: tree.bytes };
    } finally {
      const current = privateRoot(payload);
      if (current.dev !== owned.dev || current.ino !== owned.ino)
        throw new Error('Project staging identity changed; cleanup refused');
      rmSync(payload, { recursive: true, force: false });
    }
  } finally {
    unlock();
  }
}

export async function restoreProjectBackup(options: {
  id: string;
  snapshot: string;
  state?: string;
  approved: boolean;
  run?: Exec;
}) {
  if (options.approved !== true)
    throw new Error('Explicit project restore staging approval required');
  const state = options.state ?? projectBackupState();
  const restic = ResticWorkspaceAdmin.project(options.id, state);
  const run = options.run ?? executeFixed;
  const unlock = acquireStandaloneLifecycleLock(path.join(state, 'repo'));
  try {
    if (restic.inspectConfiguration() !== 'configured')
      throw new Error('Project repository unavailable');
    const storage = statfsSync(state);
    if (storage.bavail * storage.bsize < MAX_BYTES)
      throw new Error('Insufficient project restore staging space');
    const restored = await restic.restoreToStaging(options.snapshot, run);
    privateRoot(restored.restoredTo);
    if (readdirSync(restored.restoredTo).join(',') !== options.id)
      throw new Error('Unexpected restored project scope');
    const payload = path.join(restored.restoredTo, options.id);
    privateRoot(payload);
    const manifest = JSON.parse(privateText(path.join(payload, 'manifest.json'), MAX_MANIFEST));
    const details = metadata(options.id, manifest);
    const tree = inventory(payload);
    if (JSON.stringify(manifest) !== JSON.stringify({ ...details, ...tree }))
      throw new Error('Restored project manifest differs from verified payload');
    return {
      ...restored,
      projectId: options.id,
      snapshot: options.snapshot,
      verified: true as const,
    };
  } finally {
    unlock();
  }
}
