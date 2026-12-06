import { createHash } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readSync,
  realpathSync,
  rmSync,
  statfsSync,
  writeSync,
} from 'node:fs';
import path from 'node:path';

const NAME = /^node-migration-[a-f0-9-]{36}-([a-f0-9]{64})\.tar$/;
const ID = /^[a-f0-9]{64}$/;
const MAX_ARCHIVE = 128 * 1024 * 1024;
const MAX_MANIFEST = 4 * 1024 * 1024;
const MAX_ENTRIES = 25000;
const BLOCK = 512;

type Entry = { relative: string; bytes: number; sha256: string };
type ArchiveProof = {
  snapshot: string;
  tree: string;
  sha256: string;
};

/** Only the repository layout produced by native Restic; no general TAR extraction. */
function allowedMember(name: string, directory: boolean): boolean {
  if (directory) {
    return /^repo(?:\/(?:data(?:\/[a-f0-9]{2})?|index|keys|locks|snapshots))?$/.test(name);
  }
  return (
    name === 'manifest.json' ||
    name === 'repo/config' ||
    /^repo\/(?:data\/[a-f0-9]{2}|index|keys|snapshots)\/[a-f0-9]{64}$/.test(name)
  );
}

function octal(bytes: Buffer): number {
  const value = bytes.toString('ascii').replace(/\0.*$/, '').trim();
  if (!/^[0-7]+$/.test(value)) throw new Error('Unsupported TAR numeric field');
  const number = Number.parseInt(value, 8);
  if (!Number.isSafeInteger(number)) throw new Error('Invalid TAR numeric field');
  return number;
}

function readExact(fd: number, bytes: Buffer) {
  let offset = 0;
  while (offset < bytes.length) {
    const count = readSync(fd, bytes, offset, bytes.length - offset, null);
    if (!count) throw new Error('Truncated migration archive');
    offset += count;
  }
}

function writeExact(fd: number, bytes: Buffer) {
  let offset = 0;
  while (offset < bytes.length) {
    const count = writeSync(fd, bytes, offset, bytes.length - offset);
    if (!count) throw new Error('Incomplete migration archive staging write');
    offset += count;
  }
}

function verifyManifest(filename: string, files: Entry[], sha256: string): ArchiveProof {
  const value: unknown = JSON.parse(readFileSync(filename, 'utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid migration archive manifest');
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort().join(',');
  if (
    keys !== 'copiedSnapshot,files,scope,sourceSnapshot,tree,version' ||
    record.version !== 1 ||
    record.scope !== 'pockethost-node-migration' ||
    typeof record.copiedSnapshot !== 'string' ||
    !ID.test(record.copiedSnapshot) ||
    record.sourceSnapshot !== record.copiedSnapshot ||
    typeof record.tree !== 'string' ||
    !ID.test(record.tree) ||
    !Array.isArray(record.files) ||
    record.files.length !== files.length ||
    !files.some((file) => file.relative === 'config')
  ) {
    throw new Error('Invalid migration archive manifest');
  }
  const expected = new Map(files.map((file) => [file.relative, file]));
  for (const entry of record.files) {
    if (
      !entry ||
      typeof entry !== 'object' ||
      Array.isArray(entry) ||
      Object.keys(entry).sort().join(',') !== 'bytes,relative,sha256'
    ) {
      throw new Error('Invalid migration archive file metadata');
    }
    const match = expected.get(entry.relative);
    if (!match || match.bytes !== entry.bytes || match.sha256 !== entry.sha256) {
      throw new Error('Migration archive repository integrity mismatch');
    }
    expected.delete(entry.relative);
  }
  if (expected.size) throw new Error('Migration archive file inventory mismatch');
  return { snapshot: record.copiedSnapshot, tree: record.tree, sha256 };
}

/** Parse only short-name regular-file and directory TAR records into private staging. */
function unpack(fd: number, size: number, stage: string, expectedSha256: string): ArchiveProof {
  const archiveHash = createHash('sha256');
  const entries = new Set<string>();
  const directories = new Set<string>();
  const files: Entry[] = [];
  let remaining = size;
  let zeroBlocks = 0;
  const read = (length: number) => {
    if (length > remaining) throw new Error('Truncated migration archive');
    const bytes = Buffer.alloc(length);
    readExact(fd, bytes);
    archiveHash.update(bytes);
    remaining -= length;
    return bytes;
  };
  while (remaining > 0) {
    const header = read(BLOCK);
    if (header.every((byte) => byte === 0)) {
      zeroBlocks++;
      continue;
    }
    if (zeroBlocks || entries.size >= MAX_ENTRIES) {
      throw new Error('Invalid migration archive end or entry limit');
    }
    const checksum = header.reduce(
      (sum, byte, index) => sum + (index >= 148 && index < 156 ? 32 : byte),
      0,
    );
    if (
      checksum !== octal(header.subarray(148, 156)) ||
      header.toString('ascii', 257, 262) !== 'ustar'
    ) {
      throw new Error('Invalid migration TAR header');
    }
    const directory = header[156] === 53;
    if (!directory && header[156] !== 48 && header[156] !== 0) {
      throw new Error('Unsupported migration TAR member type');
    }
    const raw = header.subarray(0, 100);
    const terminator = raw.indexOf(0);
    const name = raw.subarray(0, terminator < 0 ? raw.length : terminator).toString('utf8');
    const relative = directory ? name.replace(/\/$/, '') : name;
    if (
      !allowedMember(relative, directory) ||
      entries.has(relative) ||
      (relative.includes('/') && !directories.has(path.posix.dirname(relative)))
    ) {
      throw new Error('Unexpected or duplicate migration TAR member');
    }
    entries.add(relative);
    const bytes = octal(header.subarray(124, 136));
    const target = path.join(stage, relative);
    if (directory) {
      if (bytes !== 0) throw new Error('Invalid migration TAR directory');
      mkdirSync(target, { mode: 0o700 });
      directories.add(relative);
      continue;
    }
    if (bytes > MAX_ARCHIVE || (relative === 'manifest.json' && bytes > MAX_MANIFEST)) {
      throw new Error('Migration TAR member size exceeded');
    }
    const hash = createHash('sha256');
    const output = openSync(target, 'wx', 0o600);
    try {
      let left = bytes;
      while (left > 0) {
        const chunk = read(Math.min(left, 64 * 1024));
        hash.update(chunk);
        writeExact(output, chunk);
        left -= chunk.length;
      }
    } finally {
      closeSync(output);
    }
    const padding = (BLOCK - (bytes % BLOCK)) % BLOCK;
    if (padding && !read(padding).every((byte) => byte === 0)) {
      throw new Error('Invalid migration TAR padding');
    }
    if (relative !== 'manifest.json') {
      files.push({ relative: relative.slice(5), bytes, sha256: hash.digest('hex') });
    }
  }
  if (zeroBlocks < 2 || !entries.has('manifest.json') || !directories.has('repo')) {
    throw new Error('Incomplete migration archive');
  }
  const sha256 = archiveHash.digest('hex');
  if (sha256 !== expectedSha256) throw new Error('Migration archive SHA-256 mismatch');
  return verifyManifest(path.join(stage, 'manifest.json'), files, sha256);
}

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
    throw new Error('Unverified migration archive directory');
  }
}

/** Encrypted repository verification only; key-based Restic recovery is a separate step. */
export async function withVerifiedMigrationArchive<T>(
  archive: string,
  stagingRoot: string,
  consume: (repository: string, proof: ArchiveProof) => Promise<T>,
): Promise<T> {
  const name = NAME.exec(path.basename(archive));
  if (!name || !path.isAbsolute(archive) || path.resolve(archive) !== archive) {
    throw new Error('Invalid migration archive filename');
  }
  privateDirectory(path.dirname(archive));
  privateDirectory(stagingRoot);
  const fd = openSync(archive, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  let stage: string | undefined;
  try {
    const before = fstatSync(fd);
    if (
      !before.isFile() ||
      before.nlink !== 1 ||
      before.uid !== process.getuid?.() ||
      (before.mode & 0o077) !== 0 ||
      before.size < 2 * BLOCK ||
      before.size > MAX_ARCHIVE ||
      before.size % BLOCK !== 0
    ) {
      throw new Error('Unverified migration archive file');
    }
    const free = statfsSync(stagingRoot);
    if (free.bavail * free.bsize < before.size + 64 * 1024 * 1024) {
      throw new Error('Insufficient migration archive staging space');
    }
    stage = mkdtempSync(path.join(stagingRoot, 'migration-import-'));
    const proof = unpack(fd, before.size, stage, name[1]!);
    const after = fstatSync(fd);
    const current = lstatSync(archive);
    if (
      after.size !== before.size ||
      after.mtimeMs !== before.mtimeMs ||
      after.ctimeMs !== before.ctimeMs ||
      current.ino !== before.ino ||
      current.dev !== before.dev
    ) {
      throw new Error('Migration archive changed during verification');
    }
    return await consume(path.join(stage, 'repo'), proof);
  } finally {
    closeSync(fd);
    if (stage !== undefined) rmSync(stage, { recursive: true, force: true });
  }
}
