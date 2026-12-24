import { HOSTING_STATIC_PORT_COUNT } from '../../shared/hosting-capacity.ts';
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
  type Stats,
} from 'node:fs';
import path from 'node:path';
import { readAttestedSourceFile, type AttestedSourceFile } from './hosting-source-artifact.ts';
import type { VerifiedStaticSourceArtifact } from './static-github-source.ts';
import { assetName, assertNoStaticPathConflicts } from './site-asset-validation.ts';
import { requireHostingStageHeadroom } from './hosting-staging-headroom.ts';
import {
  MAX_SITE_BYTES,
  MAX_SITE_FILES,
  MAX_SITE_FILE_BYTES,
} from '../../shared/static-site-assets.ts';
import {
  validateName,
  type RecordOnDisk,
  type FleetFile,
  type FleetProject,
} from './site-fleet-contract.ts';
import { readRecoveryRecord } from '../../shared/hosting-recovery-record.ts';

const RELEASE = /^r-[a-f0-9]{32}$/;
const MARKER_NAME = '.pockethost-site.json';
const MAX_FILE = 2 * 1024 * 1024;

export function directory(folder: string): void {
  const s = lstatSync(folder);
  if (!s.isDirectory() || s.isSymbolicLink() || realpathSync(folder) !== folder)
    throw new Error('Site directory not canonical or linked');
}
export function fileAt(folder: string, name: string): Buffer {
  const filename = path.join(folder, name);
  const stat = lstatSync(filename);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_FILE)
    throw new Error('Unsafe owned static asset');
  return readFileSync(filename);
}
export function requireRelease(root: string, release: string): string {
  if (!RELEASE.test(release)) throw new Error('Invalid owned release identity');
  const folder = path.join(root, 'releases', release);
  directory(folder);
  if (!fileAt(folder, 'index.html').length) throw new Error('Missing owned homepage');
  return folder;
}

export function readStaticSiteRecord(folder: string, id: string, firstPort: number): RecordOnDisk {
  directory(folder);
  const raw = fileAt(folder, MARKER_NAME);
  if (raw.length > 8192) throw new Error('Oversized site ownership record');
  const m: unknown = JSON.parse(raw.toString('utf8'));
  if (!m || typeof m !== 'object') throw new Error('Missing owner');
  const v = m as RecordOnDisk;
  if (
    v.schema !== 1 ||
    v.id !== id ||
    v.owner !== 'pockethost-h2' ||
    typeof v.instance !== 'string' ||
    !/^[0-9a-f-]{36}$/.test(v.instance) ||
    validateName(v.name) !== v.name ||
    !Number.isSafeInteger(v.port) ||
    v.port < firstPort ||
    v.port >= firstPort + HOSTING_STATIC_PORT_COUNT ||
    (v.activeRelease !== null && !RELEASE.test(v.activeRelease)) ||
    (v.previousRelease !== null && !RELEASE.test(v.previousRelease)) ||
    typeof v.createdAt !== 'string' ||
    v.createdAt.length > 40 ||
    !Array.isArray(v.history) ||
    v.history.length > 32 ||
    v.history.some(
      (h) =>
        !h ||
        typeof h.at !== 'string' ||
        h.at.length > 40 ||
        !['publish', 'rollback', 'restore', 'prune'].includes(h.action) ||
        (h.from !== null && !RELEASE.test(h.from)) ||
        !RELEASE.test(h.to),
    ) ||
    (v.process !== null &&
      (!v.process ||
        !Number.isSafeInteger(v.process.pid) ||
        v.process.pid < 2 ||
        !/^\d+$/.test(v.process.ticks) ||
        typeof v.process.startedAt !== 'string' ||
        v.process.startedAt.length > 40))
  )
    throw new Error('Invalid owned site marker');
  if (v.recovery !== undefined) readRecoveryRecord(v.recovery, 'stopped');
  directory(path.join(folder, 'releases'));
  if (v.activeRelease) requireRelease(folder, v.activeRelease);
  if (v.previousRelease) requireRelease(folder, v.previousRelease);
  return v;
}

export function assertRemovalSnapshot(item: FleetProject, expected: unknown): void {
  if (
    !expected ||
    typeof expected !== 'object' ||
    Object.keys(expected).length !== 2 ||
    !('activeRelease' in expected) ||
    !('releases' in expected) ||
    expected.activeRelease !== item.activeRelease ||
    expected.releases !== item.releases
  )
    throw new Error('Site changed; refresh before removal');
}

type ReleaseFile = {
  name: string;
  bytes: FleetFile['bytes'] | { root: string; entry: AttestedSourceFile };
};
export type StaticReleaseInput = ReadonlyArray<FleetFile> | VerifiedStaticSourceArtifact;

export function normalizeStaticRelease(incoming: StaticReleaseInput): ReadonlyArray<ReleaseFile> {
  let inputs: ReadonlyArray<ReleaseFile>;
  if ('artifact' in incoming) {
    const { artifact, assets } = incoming;
    if (artifact.files.length !== assets.length || assets.length > MAX_SITE_FILES)
      throw new RangeError('Static artifact inventory mismatch');
    const entries = new Map(artifact.files.map((entry) => [entry.relative, entry]));
    if (entries.size !== assets.length) throw new RangeError('Static artifact inventory mismatch');
    inputs = assets.map(({ name, relative }) => {
      const entry = entries.get(relative);
      if (!entry) throw new RangeError('Static artifact inventory mismatch');
      entries.delete(relative);
      return { name, bytes: { root: artifact.directory, entry } };
    });
  } else {
    if (!Array.isArray(incoming) || incoming.some((file) => !Buffer.isBuffer(file.bytes)))
      throw new RangeError('Unsafe site asset size or duplicate');
    inputs = incoming;
  }
  if (!inputs.length || inputs.length > MAX_SITE_FILES)
    throw new RangeError('Invalid site file count');
  const seen = new Set<string>();
  let total = 0;
  let homepage = false;
  const files = inputs.map((file) => {
    const name = assetName(file.name);
    const length = Buffer.isBuffer(file.bytes) ? file.bytes.length : file.bytes.entry.bytes;
    if (
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > MAX_SITE_FILE_BYTES ||
      (total += length) > MAX_SITE_BYTES ||
      seen.has(name.toLowerCase())
    )
      throw new RangeError('Unsafe site asset size or duplicate');
    seen.add(name.toLowerCase());
    if (name === 'index.html' && length > 0) homepage = true;
    return { name, bytes: file.bytes };
  });
  assertNoStaticPathConflicts(seen);
  if (!homepage) throw new RangeError('Site requires root index.html');
  if ('artifact' in incoming && total !== incoming.artifact.bytes)
    throw new RangeError('Static artifact byte total mismatch');
  return files;
}

/** A Static release is a public payload, not a credential store. This narrow
 * guard detects obvious private key / GitHub token shapes, not arbitrary
 * secrets. Scan bounded chunks with overlap across artifact read boundaries.
 */
function staticPublicPayloadGuard(name: string): (chunk: Uint8Array) => void {
  const text =
    /(?:\.(?:html?|css|js|mjs|json|xml|txt|md|ya?ml|svg)|\.ya?ml\.dist|\.css\.sample|(?:^|\/)VERSION)$/i.test(
      name,
    );
  if (!text) return () => {};
  let tail = '';
  const obviousPrivateMaterial =
    /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----[\r\n\t ]+[A-Za-z0-9+/]{32}|\bgh[pousr]_[A-Za-z0-9]{36,}|\bgithub_pat_[A-Za-z0-9_]{80,}/;
  return (chunk: Uint8Array) => {
    for (let offset = 0; offset < chunk.byteLength; offset += 64 * 1024) {
      const part = chunk.subarray(offset, offset + 64 * 1024);
      const contents =
        tail + Buffer.from(part.buffer, part.byteOffset, part.byteLength).toString('latin1');
      if (obviousPrivateMaterial.test(contents))
        throw new RangeError(
          'Static release contains private-key or token-like material; remove it from public files',
        );
      tail = contents.slice(-512);
    }
  };
}

/** Publish a private staging tree of prevalidated files; never clean older releases. */
export function stageStaticRelease(releases: string, files: ReadonlyArray<ReleaseFile>): string {
  const bytes = files.reduce(
    (sum, file) => sum + (Buffer.isBuffer(file.bytes) ? file.bytes.length : file.bytes.entry.bytes),
    0,
  );
  requireHostingStageHeadroom(releases, bytes, 'Static release staging');
  const stage = mkdtempSync(path.join(releases, '.stage-'));
  const stat = lstatSync(stage);
  if (!stat.isDirectory() || stat.isSymbolicLink() || realpathSync(stage) !== stage)
    throw new Error('Site directory not canonical or linked');
  try {
    for (const file of files) {
      const verifyPublic = staticPublicPayloadGuard(file.name);
      const dest = path.join(stage, file.name);
      mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
      if (Buffer.isBuffer(file.bytes)) {
        verifyPublic(file.bytes);
        writeFileSync(dest, file.bytes, { mode: 0o600, flag: 'wx' });
      } else {
        const { root, entry } = file.bytes;
        const fd = openSync(dest, 'wx', 0o600);
        try {
          readAttestedSourceFile(root, entry, (chunk) => {
            verifyPublic(chunk);
            writeFileSync(fd, chunk);
          });
          if (fstatSync(fd).size !== entry.bytes)
            throw new Error('Incomplete Static artifact copy');
        } finally {
          closeSync(fd);
        }
      }
    }
    const revision = 'r-' + randomUUID().replaceAll('-', '');
    renameSync(stage, path.join(releases, revision));
    return revision;
  } catch (error) {
    const current = lstatSync(stage);
    if (current.dev !== stat.dev || current.ino !== stat.ino || realpathSync(stage) !== stage)
      throw new Error('Static staging ownership changed; cleanup refused', { cause: error });
    rmSync(stage, { recursive: true, force: false });
    throw error;
  }
}

/** Refuse foreign or linked entries before moving an owned, stopped site out of service. */
export function verifyStaticSiteTree(folder: string) {
  const hash = createHash('sha256');
  const device = lstatSync(folder).dev;
  let entriesCount = 0;
  let bytes = 0;
  const attest = (name: string, stat: Stats) => {
    if (stat.uid !== process.getuid?.() || stat.dev !== device || (stat.mode & 0o022) !== 0)
      throw new Error('Unsafe or foreign site entry');
    entriesCount += 1;
    if (stat.isFile()) bytes += stat.size;
    hash.update(
      JSON.stringify([
        path.relative(folder, name),
        stat.dev,
        stat.ino,
        stat.uid,
        stat.mode,
        stat.nlink,
        stat.size,
        stat.mtimeMs,
        stat.ctimeMs,
      ]),
    );
  };
  const directory = (name: string) => {
    const stat = lstatSync(name);
    if (!stat.isDirectory() || stat.isSymbolicLink() || realpathSync(name) !== name)
      throw new Error('Unsafe site directory');
    attest(name, stat);
  };
  const file = (name: string) => {
    const stat = lstatSync(name);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1)
      throw new Error('Unsafe or linked site file');
    attest(name, stat);
  };
  directory(folder);
  const entries = readdirSync(folder);
  if (entries.some((name) => !['.pockethost-site.json', 'activity.log', 'releases'].includes(name)))
    throw new Error('Unexpected site files; removal requires review');
  file(path.join(folder, '.pockethost-site.json'));
  if (entries.includes('activity.log')) file(path.join(folder, 'activity.log'));
  const releases = path.join(folder, 'releases');
  directory(releases);
  const versions = readdirSync(releases).sort();
  if (versions.length > 16 || versions.some((name) => !RELEASE.test(name)))
    throw new Error('Unexpected release entries; removal requires review');
  let visited = 0;
  function walk(root: string, depth: number): void {
    directory(root);
    if (depth > 6) throw new Error('Unexpected site directory depth');
    for (const entry of readdirSync(root, { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    )) {
      if (++visited > 12000) throw new Error('Unexpected site tree size');
      const filename = path.join(root, entry.name);
      if (entry.isDirectory() && !entry.isSymbolicLink()) walk(filename, depth + 1);
      else file(filename);
    }
  }
  for (const version of versions) walk(path.join(releases, version), 0);
  return { revision: hash.digest('hex'), entries: entriesCount, bytes };
}

export function removeStaticSiteTree(folder: string): void {
  verifyStaticSiteTree(folder);
  // Commit removal by renaming first. Interrupted cleanup is inert and never served.
  const quarantine = path.join(path.dirname(folder), '.removed-' + randomUUID());
  renameSync(folder, quarantine);
  rmSync(quarantine, { recursive: true, force: false });
}

export function readStaticSiteLogs(folder: string): string[] {
  const filename = path.join(folder, 'activity.log');
  if (!existsSync(filename)) return [];
  const stat = lstatSync(filename);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Unsafe owned log');
  const fd = openSync(filename, 'r');
  try {
    const count = Math.min(fstatSync(fd).size, 8192);
    const buffer = Buffer.alloc(count);
    readSync(fd, buffer, 0, count, fstatSync(fd).size - count);
    return buffer
      .toString('utf8')
      .split('\n')
      .filter(Boolean)
      .slice(-25)
      .map((line) =>
        [...line]
          .filter((char) => {
            const code = char.charCodeAt(0);
            return code >= 32 && code !== 127;
          })
          .join('')
          .slice(0, 200),
      );
  } finally {
    closeSync(fd);
  }
}
