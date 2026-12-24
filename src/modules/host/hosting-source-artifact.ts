import os from 'node:os';
import { createHash } from 'node:crypto';
import {
  rmdirSync,
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readSync,
  realpathSync,
  rmSync,
  writeSync,
} from 'node:fs';
import path from 'node:path';

export interface SourceArtifactBudget {
  maxFiles: number;
  maxFileBytes: number;
  maxTotalBytes: number;
  maxPathBytes: number;
  maxDepth: number;
}
export interface SourceArtifactEntry {
  relative: string;
  bytes: number;
  sha256?: string;
}
export interface VerifiedSourceArtifact {
  directory: string;
  files: ReadonlyArray<Required<SourceArtifactEntry>>;
  bytes: number;
}
type Chunks = Iterable<Uint8Array> | AsyncIterable<Uint8Array>;
const SHA = /^[a-f0-9]{64}$/;
const SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
const WRITE_CHUNK = 64 * 1024;

function privateDirectory(directory: string) {
  const stat = lstatSync(directory);
  if (
    !path.isAbsolute(directory) ||
    path.resolve(directory) !== directory ||
    realpathSync(directory) !== directory ||
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    stat.uid !== process.getuid?.() ||
    (stat.mode & 0o077) !== 0
  )
    throw new Error('Unsafe private source artifact directory');
  return stat;
}

export function validatedEntries(
  entries: ReadonlyArray<SourceArtifactEntry>,
  budget: SourceArtifactBudget,
) {
  const caps = [
    budget.maxFiles,
    budget.maxFileBytes,
    budget.maxTotalBytes,
    budget.maxPathBytes,
    budget.maxDepth,
  ];
  if (caps.some((value) => !Number.isSafeInteger(value) || value < 1))
    throw new RangeError('Invalid source artifact budget');
  if (!entries.length || entries.length > budget.maxFiles)
    throw new RangeError('Source artifact file count exceeded');
  let total = 0;
  const aliases = new Map<string, { spelling: string; file: boolean }>();
  const result = entries.map((entry) => {
    const { relative, bytes, sha256 } = entry;
    if (
      typeof relative !== 'string' ||
      Buffer.byteLength(relative) > budget.maxPathBytes ||
      !Number.isSafeInteger(bytes) ||
      bytes < 0 ||
      bytes > budget.maxFileBytes ||
      (sha256 !== undefined && (typeof sha256 !== 'string' || !SHA.test(sha256)))
    )
      throw new RangeError('Invalid source artifact entry');
    const parts = relative.split('/');
    if (parts.length > budget.maxDepth || parts.some((part) => !SEGMENT.test(part)))
      throw new RangeError('Unsafe source artifact path');
    for (let i = 0; i < parts.length; i++) {
      const spelling = parts.slice(0, i + 1).join('/');
      const file = i === parts.length - 1;
      const key = spelling.toLowerCase();
      const prior = aliases.get(key);
      if (prior && (prior.spelling !== spelling || prior.file || file))
        throw new RangeError('Conflicting source artifact path');
      aliases.set(key, { spelling, file });
    }
    if (bytes > budget.maxTotalBytes - total)
      throw new RangeError('Source artifact total bytes exceeded');
    total += bytes;
    return Object.freeze({ relative, bytes, ...(sha256 !== undefined ? { sha256 } : {}) });
  });
  return { entries: result, total };
}

function writeAll(fd: number, part: Uint8Array) {
  let next = 0;
  while (next < part.byteLength) {
    const count = writeSync(fd, part, next, part.byteLength - next);
    if (!Number.isSafeInteger(count) || count <= 0)
      throw new Error('Incomplete source artifact write');
    next += count;
  }
}

async function materialize(
  directory: string,
  entry: ReturnType<typeof validatedEntries>['entries'][number],
  chunks: Chunks,
) {
  const filename = path.join(directory, entry.relative);
  mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
  const fd = openSync(
    filename,
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
    0o600,
  );
  const hash = createHash('sha256');
  let written = 0;
  try {
    for await (const chunk of chunks) {
      if (!(chunk instanceof Uint8Array) || chunk.byteLength > entry.bytes - written)
        throw new RangeError('Source artifact exceeded declared file bytes');
      for (let offset = 0; offset < chunk.byteLength; offset += WRITE_CHUNK) {
        const part = chunk.subarray(offset, Math.min(chunk.byteLength, offset + WRITE_CHUNK));
        writeAll(fd, part);
        hash.update(part);
        written += part.byteLength;
      }
    }
    const stat = fstatSync(fd);
    if (
      written !== entry.bytes ||
      stat.size !== written ||
      !stat.isFile() ||
      stat.nlink !== 1 ||
      stat.uid !== process.getuid?.() ||
      (stat.mode & 0o077) !== 0
    )
      throw new Error('Source artifact file length or ownership mismatch');
    const sha256 = hash.digest('hex');
    if (entry.sha256 !== undefined && sha256 !== entry.sha256)
      throw new Error('Source artifact content digest mismatch');
    return Object.freeze({ relative: entry.relative, bytes: written, sha256 });
  } finally {
    closeSync(fd);
  }
}

/**
 * Materialize a pre-reviewed bounded file plan sequentially in a private scratch directory.
 * The caller supplies the existing runtime-specific admission budget and source adapter.
 * No release identity, authorization, project state or runtime execution is changed here.
 * The consumer may use the artifact only within this scope; it owns any separate commit.
 */
export async function withStagedSourceArtifact<T>(
  stagingRoot: string,
  entries: ReadonlyArray<SourceArtifactEntry>,
  budget: SourceArtifactBudget,
  read: (entry: Readonly<SourceArtifactEntry>) => Chunks,
  consume: (artifact: VerifiedSourceArtifact) => T | Promise<T>,
): Promise<T> {
  const plan = validatedEntries(entries, budget);
  privateDirectory(stagingRoot);
  const directory = mkdtempSync(path.join(stagingRoot, 'source-artifact-'));
  const identity = privateDirectory(directory);
  const files: Array<Required<SourceArtifactEntry>> = [];
  function cleanup() {
    // Cleanup only our private directory, not an unrelated replacement.
    const current = lstatSync(directory, { throwIfNoEntry: false });
    if (current) {
      if (
        current.dev !== identity.dev ||
        current.ino !== identity.ino ||
        !current.isDirectory() ||
        current.isSymbolicLink()
      )
        throw new Error('Source artifact staging identity changed');
      rmSync(directory, { recursive: true });
    }
  }
  let result: T;
  try {
    for (const entry of plan.entries) files.push(await materialize(directory, entry, read(entry)));
    result = await consume(
      Object.freeze({ directory, files: Object.freeze(files), bytes: plan.total }),
    );
  } catch (error) {
    try {
      cleanup();
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        'Source artifact failed and staging cleanup was refused',
      );
    }
    throw error;
  }
  cleanup();
  return result;
}

/** A file already attested by its owning release proof; no arbitrary user paths. */
export type AttestedSourceFile = Required<SourceArtifactEntry>;

function sourceFilename(root: string, relative: string, createParents: boolean) {
  privateDirectory(root);
  const parts = relative.split('/');
  if (parts.some((part) => !SEGMENT.test(part))) throw new Error('Unsafe attested source path');
  let directory = root;
  for (const part of parts.slice(0, -1)) {
    directory = path.join(directory, part);
    if (createParents && !lstatSync(directory, { throwIfNoEntry: false }))
      mkdirSync(directory, { mode: 0o700 });
    privateDirectory(directory);
  }
  return path.join(directory, parts.at(-1)!);
}

/** Synchronous verified chunks; caller must consume each chunk before the next read. */
export function readAttestedSourceFile(
  root: string,
  entry: AttestedSourceFile,
  onChunk?: (chunk: Uint8Array) => void,
) {
  if (!Number.isSafeInteger(entry.bytes) || entry.bytes < 0 || !SHA.test(entry.sha256))
    throw new Error('Invalid attested source descriptor');
  const filename = sourceFilename(root, entry.relative, false);
  const before = lstatSync(filename);
  if (
    !before.isFile() ||
    before.isSymbolicLink() ||
    before.nlink !== 1 ||
    before.uid !== process.getuid?.() ||
    before.size !== entry.bytes
  )
    throw new Error('Attested source file identity mismatch');
  const fd = openSync(filename, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const opened = fstatSync(fd);
    if (
      !opened.isFile() ||
      opened.dev !== before.dev ||
      opened.ino !== before.ino ||
      opened.uid !== before.uid ||
      opened.nlink !== 1 ||
      opened.size !== entry.bytes
    )
      throw new Error('Attested source changed before read');
    const hash = createHash('sha256');
    const buffer = Buffer.allocUnsafe(WRITE_CHUNK);
    let read = 0;
    for (;;) {
      const count = readSync(fd, buffer, 0, Math.min(buffer.length, entry.bytes - read + 1), null);
      if (!count) break;
      if (count > entry.bytes - read) throw new Error('Attested source file grew');
      const chunk = buffer.subarray(0, count);
      hash.update(chunk);
      onChunk?.(chunk);
      read += count;
    }
    const after = fstatSync(fd);
    const current = lstatSync(filename);
    if (
      read !== entry.bytes ||
      hash.digest('hex') !== entry.sha256 ||
      after.size !== before.size ||
      after.mtimeMs !== before.mtimeMs ||
      current.dev !== before.dev ||
      current.ino !== before.ino ||
      current.size !== before.size ||
      current.mtimeMs !== before.mtimeMs ||
      current.nlink !== 1 ||
      !current.isFile() ||
      current.isSymbolicLink()
    )
      throw new Error('Attested source bytes or identity changed');
  } finally {
    closeSync(fd);
  }
}

export function verifyAttestedSourceFile(root: string, entry: AttestedSourceFile) {
  readAttestedSourceFile(root, entry);
}

/** Copy one verified payload file without buffering it; caller owns disposable target root and cleanup. */
export function copyAttestedSourceFile(from: string, to: string, entry: AttestedSourceFile) {
  const target = sourceFilename(to, entry.relative, true);
  const fd = openSync(
    target,
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
    0o600,
  );
  try {
    readAttestedSourceFile(from, entry, (chunk) => writeAll(fd, chunk));
    if (fstatSync(fd).size !== entry.bytes) throw new Error('Incomplete attested source copy');
  } finally {
    closeSync(fd);
  }
  verifyAttestedSourceFile(to, entry);
}

/** Bounded manifest followed by ordered raw file bytes. The authenticated request
 * owner supplies the exact transport length and inactivity/encoding guards. */
export async function withFramedSourceArtifact<T>(
  stagingRoot: string,
  budget: SourceArtifactBudget,
  body: AsyncIterable<Uint8Array>,
  contentLength: number,
  consume: (artifact: VerifiedSourceArtifact) => T | Promise<T>,
): Promise<T> {
  const maxManifest = 64 * 1024;
  if (
    !Number.isSafeInteger(contentLength) ||
    contentLength < 5 ||
    contentLength > 4 + maxManifest + budget.maxTotalBytes
  )
    throw new RangeError('Invalid source artifact frame length');
  const iterator = body[Symbol.asyncIterator]();
  let remainder: Uint8Array = new Uint8Array(0);
  let received = 0;
  let ended = false;
  async function fill() {
    while (!remainder.byteLength && !ended) {
      const next = await iterator.next();
      if (next.done) {
        ended = true;
        break;
      }
      if (!(next.value instanceof Uint8Array) || next.value.byteLength > contentLength - received)
        throw new RangeError('Source artifact frame exceeded declared length');
      received += next.value.byteLength;
      remainder = next.value;
    }
  }
  async function* take(bytes: number) {
    let remaining = bytes;
    while (remaining > 0) {
      await fill();
      if (!remainder.byteLength) throw new Error('Truncated source artifact frame');
      const count = Math.min(remaining, remainder.byteLength, WRITE_CHUNK);
      const slice = remainder.subarray(0, count);
      remainder = remainder.subarray(count);
      remaining -= count;
      yield slice;
    }
  }
  async function readExact(bytes: number) {
    const result = Buffer.alloc(bytes);
    let offset = 0;
    for await (const chunk of take(bytes)) {
      result.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return result;
  }
  try {
    const manifestBytes = (await readExact(4)).readUInt32BE();
    if (manifestBytes < 2 || manifestBytes > maxManifest || manifestBytes > contentLength - 4)
      throw new RangeError('Invalid source artifact manifest length');
    const raw: unknown = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(await readExact(manifestBytes)),
    );
    if (!Array.isArray(raw)) throw new TypeError('Invalid source artifact manifest');
    const entries = raw.map((entry: unknown): SourceArtifactEntry => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry))
        throw new TypeError('Invalid source artifact manifest entry');
      const obj = entry as Record<string, unknown>;
      if (
        Object.keys(obj).some((key) => key !== 'relative' && key !== 'bytes' && key !== 'sha256') ||
        typeof obj.relative !== 'string' ||
        typeof obj.bytes !== 'number' ||
        ('sha256' in obj && typeof obj.sha256 !== 'string')
      )
        throw new TypeError('Invalid source artifact manifest entry');
      return {
        relative: obj.relative,
        bytes: obj.bytes,
        ...(typeof obj.sha256 === 'string' ? { sha256: obj.sha256 } : {}),
      };
    });
    const plan = validatedEntries(entries, budget);
    if (4 + manifestBytes + plan.total !== contentLength)
      throw new Error('Source artifact frame length does not match manifest');
    return await withStagedSourceArtifact(
      stagingRoot,
      plan.entries,
      budget,
      (entry) => take(entry.bytes),
      async (artifact) => {
        await fill();
        if (!ended || remainder.byteLength || received !== contentLength)
          throw new Error('Trailing or incomplete source artifact frame');
        return await consume(artifact);
      },
    );
  } catch (error) {
    try {
      if (!ended) await iterator.return?.();
    } catch (closeError) {
      throw new AggregateError(
        [error, closeError],
        'Source artifact frame failed and stream cleanup failed',
      );
    }
    throw error;
  }
}

/** Own only a host-created private scratch root; nested payload cleanup belongs to the artifact writer. */
export async function withSourceArtifactScratch<T>(
  kind: 'node' | 'static' | 'python',
  stage: (root: string) => Promise<T>,
): Promise<T> {
  const root = mkdtempSync(path.join(os.tmpdir(), `pockethost-${kind}-artifact-`));
  const identity = lstatSync(root);
  function clean() {
    const current = lstatSync(root);
    if (
      !current.isDirectory() ||
      current.isSymbolicLink() ||
      current.dev !== identity.dev ||
      current.ino !== identity.ino
    )
      throw new Error('Artifact scratch identity changed');
    rmdirSync(root);
  }
  let result: T;
  try {
    result = await stage(root);
  } catch (error) {
    try {
      clean();
    } catch (cleanup) {
      throw new AggregateError([error, cleanup], 'Artifact stage and scratch cleanup refused');
    }
    throw error;
  }
  clean();
  return result;
}
