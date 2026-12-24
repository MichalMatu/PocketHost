import { createHash, randomBytes } from 'node:crypto';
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
import { absent, atomic, privateText } from './node-runit-storage.ts';
import { writeAtomicReplacement } from './atomic-replacement.ts';
import { privateRoot } from './hosting-deletion-tree.ts';
import { acquireStandaloneLifecycleLock } from './termux-file-attestation.ts';
import { ResticWorkspaceAdmin } from './termux-restic-admin.ts';
import { executeFixed, type Exec } from './termux-admin.ts';

const ID = /^(site|node|python)-[a-f0-9]{32}$/;
const RELEASE = /^r-[a-f0-9]{32}$/;
const STAGING = /^restore-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const SNAPSHOT = /^[a-f0-9]{64}$/;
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
      if (
        [...name].some((character) => {
          const code = character.charCodeAt(0);
          return code <= 31 || code === 127;
        }) ||
        directories.length + files.length >= MAX_ENTRIES
      )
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

function incompleteSnapshotMarker(state: string, id: string, snapshot: string) {
  if (!ID.test(id) || !SNAPSHOT.test(snapshot) || path.resolve(state) !== state)
    throw new RangeError('Invalid backup quality identity');
  return { folder: path.join(state, 'incomplete-snapshots'), name: id + '-' + snapshot };
}

function attemptReceipt(state: string, id: string, snapshot: string, attempt: string) {
  if (!ID.test(id) || !SNAPSHOT.test(snapshot) || !/^[a-f0-9]{32}$/.test(attempt))
    throw new RangeError('Invalid backup attempt identity');
  return {
    folder: path.join(state, 'completed-attempts'),
    name: id + '-' + attempt + '-' + snapshot,
  };
}

export function projectBackupIncomplete(
  state: string,
  id: string,
  snapshot: string,
  attempt?: string | null,
) {
  const { folder, name } = incompleteSnapshotMarker(state, id, snapshot);
  try {
    if (absent(state)) return attempt !== undefined;
    privateRoot(state);
    if (!absent(folder)) {
      privateRoot(folder);
      // A damaged legacy marker denies only its snapshot, not the whole listing.
      if (!absent(path.join(folder, name))) return true;
    }
    if (attempt === undefined) return false; // Historical snapshots retain legacy semantics.
    if (attempt === null) return true;
    const complete = attemptReceipt(state, id, snapshot, attempt);
    privateRoot(complete.folder);
    return privateText(path.join(complete.folder, complete.name), 32) !== 'complete\n';
  } catch {
    return true;
  }
}

function recordCompletedAttempt(state: string, id: string, snapshot: string, attempt: string) {
  const { folder, name } = attemptReceipt(state, id, snapshot, attempt);
  privateRoot(state);
  if (absent(folder)) mkdirSync(folder, { mode: 0o700 });
  privateRoot(folder);
  if (!absent(path.join(folder, name))) throw new Error('Backup attempt receipt collision');
  // If this receipt is lost, the tagged snapshot remains incomplete, never implicitly trusted.
  atomic(folder, name, 'complete\n');
  if (projectBackupIncomplete(state, id, snapshot, attempt))
    throw new Error('Backup attempt receipt unconfirmed');
}

function cleanupOwnedPayload(payload: string, owned: ReturnType<typeof privateRoot>) {
  const current = privateRoot(payload);
  if (current.dev !== owned.dev || current.ino !== owned.ino)
    throw new Error('Project staging identity changed; cleanup refused');
  rmSync(payload, { recursive: true, force: false });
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
      // A unique attempt tag follows every snapshot Restic may publish.
      // No successful receipt means the attempt is not restorable, even after a crash.
      const attempt = randomBytes(16).toString('hex');
      await restic.backup(run, attempt);
      const created = await restic.projectAttempt(attempt, run);
      if (created.length !== 1)
        throw new Error('Project backup receipt unconfirmed; refresh inventory');
      recordCompletedAttempt(state, id, created[0]!.id, attempt);
      return { snapshot: created[0]!.id, projectId: id, scope: details.scope, bytes: tree.bytes };
    } finally {
      cleanupOwnedPayload(payload, owned);
    }
  } finally {
    unlock();
  }
}

function restoreReceiptLocation(state: string, id: string, snapshot: string) {
  if (!ID.test(id) || !SNAPSHOT.test(snapshot) || path.resolve(state) !== state)
    throw new RangeError('Invalid staging receipt identity');
  return { folder: path.join(state, 'restore-receipts'), name: id + '-' + snapshot + '.json' };
}

function writeRestoreReceipt(folder: string, name: string, receipt: object): void {
  privateRoot(folder);
  const target = path.join(folder, name);
  if (!absent(target)) privateText(target, 1024);
  writeAtomicReplacement(
    path.join(folder, '.restore-receipt-' + randomBytes(16).toString('hex')),
    target,
    JSON.stringify(receipt),
    { mode: 0o600, flush: true },
  );
}

function restoredPayload(state: string, id: string, stagingId: string) {
  if (!STAGING.test(stagingId)) throw new Error('Invalid staging directory');
  const restores = path.join(state, 'restores');
  privateRoot(restores);
  const restoredTo = path.join(restores, stagingId);
  privateRoot(restoredTo);
  if (readdirSync(restoredTo).join(',') !== id)
    throw new Error('Unexpected restored project scope');
  const payload = path.join(restoredTo, id);
  privateRoot(payload);
  return { restoredTo, payload };
}

/** A read never attempts another restore or reveals filesystem paths. */
export function readProjectRestoreReceipt(state: string, projectId: string, snapshot: string) {
  const identity = { projectId, snapshot };
  const { folder, name } = restoreReceiptLocation(state, projectId, snapshot);
  try {
    if (absent(state)) return { ...identity, state: 'none' as const };
    privateRoot(state);
    if (absent(folder)) return { ...identity, state: 'none' as const };
    privateRoot(folder);
    const file = path.join(folder, name);
    if (absent(file)) return { ...identity, state: 'none' as const };
    const value = JSON.parse(privateText(file, 1024));
    if (
      value.projectId !== projectId ||
      value.snapshot !== snapshot ||
      value.state !== 'verified' ||
      typeof value.stagingId !== 'string'
    )
      throw new Error('Staging outcome unavailable');
    const { payload } = restoredPayload(state, projectId, value.stagingId);
    privateText(path.join(payload, 'manifest.json'), MAX_MANIFEST);
    return { ...identity, state: 'verified' as const, stagingId: value.stagingId };
  } catch {
    return { ...identity, state: 'unconfirmed' as const };
  }
}

function verifyStagedPayload(state: string, id: string, snapshot: string, stagingId: string) {
  const { restoredTo, payload } = restoredPayload(state, id, stagingId);
  const manifest = JSON.parse(privateText(path.join(payload, 'manifest.json'), MAX_MANIFEST));
  const details = metadata(id, manifest);
  const tree = inventory(payload);
  if (JSON.stringify(manifest) !== JSON.stringify({ ...details, ...tree }))
    throw new Error('Restored project manifest differs from verified payload');
  return { restoredTo, projectId: id, snapshot, verified: true as const };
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
  const { id, snapshot } = options;
  const { folder, name } = restoreReceiptLocation(state, id, snapshot);
  const restic = ResticWorkspaceAdmin.project(id, state);
  const run = options.run ?? executeFixed;
  const unlock = acquireStandaloneLifecycleLock(path.join(state, 'repo'));
  try {
    if (restic.inspectConfiguration() !== 'configured')
      throw new Error('Project repository unavailable');
    const owned = await restic.projectSnapshot(snapshot, run);
    if (projectBackupIncomplete(state, id, snapshot, owned.backupAttempt))
      throw new Error('Incomplete backup cannot be restored');
    const saved = readProjectRestoreReceipt(state, id, snapshot);
    if (saved.state === 'verified')
      return verifyStagedPayload(state, id, snapshot, saved.stagingId);
    if (saved.state !== 'none') throw new Error('Previous restore outcome requires inspection');
    const storage = statfsSync(state);
    if (storage.bavail * storage.bsize < MAX_BYTES)
      throw new Error('Insufficient project restore staging space');
    if (absent(folder)) mkdirSync(folder, { mode: 0o700 });
    privateRoot(folder);
    // Persist the attempt before Restic writes so reloads cannot blindly repeat it.
    writeRestoreReceipt(folder, name, { projectId: id, snapshot, state: 'unconfirmed' });
    // The Restic owner creates the opaque target, but durably records it before
    // the native restore may materialize any bytes. Unconfirmed attempts remain fenced.
    const restored = await restic.restoreToStaging(snapshot, run, (stagingId) => {
      if (!STAGING.test(stagingId)) throw new Error('Invalid restore staging identity');
      writeRestoreReceipt(folder, name, {
        projectId: id,
        snapshot,
        state: 'unconfirmed',
        stagingId,
      });
    });
    const stagingId = path.basename(restored.restoredTo);
    const verified = verifyStagedPayload(state, id, snapshot, stagingId);
    writeRestoreReceipt(folder, name, { projectId: id, snapshot, state: 'verified', stagingId });
    return verified;
  } finally {
    unlock();
  }
}
