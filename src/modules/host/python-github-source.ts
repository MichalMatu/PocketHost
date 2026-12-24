import { createHash } from 'node:crypto';
import {
  withStagedSourceArtifact,
  type VerifiedSourceArtifact,
} from './hosting-source-artifact.ts';
import { suggestPythonSourcePlan } from '../../shared/python-source-plan.ts';
import { validPythonSourcePath } from './python-project-host.ts';
import { suggestPythonFrontendCommands } from './python-frontend-command-plan.ts';
import { pythonHttpHintPaths, suggestPythonHttpSettings } from './python-http-hints.ts';
import { suggestPythonGuestPackages } from './python-guest-package-hints.ts';

const SHA = /^[a-f0-9]{40}$/;
const MAX_FILE = 8 * 1024 * 1024;
const MAX_TOTAL = 64 * 1024 * 1024;
const MAX_FILES = 2048;

interface PinnedReader {
  repository: string;
  commit: string;
  directory: string;
  read: (route: string, limit: number) => Promise<unknown>;
}

interface BlobEntry {
  path: string;
  sha: string;
  size: number;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid GitHub Python source response');
  return value as Record<string, unknown>;
}

function shaOf(value: unknown): string {
  if (typeof value !== 'string' || !SHA.test(value))
    throw new Error('Invalid GitHub source object identity');
  return value;
}

/** Resolve the selected directory from the exact commit, not a mutable branch. */
async function listing(input: PinnedReader): Promise<BlobEntry[]> {
  const { commit, directory, read } = input;
  const info = record(await read('/commits/' + shaOf(commit), 1024 * 1024));
  if (info.sha !== commit) throw new Error('GitHub commit changed');
  let tree = shaOf(record(record(info.commit).tree).sha);
  if (directory) {
    for (const part of directory.split('/')) {
      const current = record(await read('/git/trees/' + tree, 2 * 1024 * 1024));
      if (current.truncated !== false || !Array.isArray(current.tree))
        throw new Error('Incomplete GitHub source directory');
      const matches = current.tree.map(record).filter((entry) => entry.path === part);
      if (matches.length !== 1 || matches[0]?.type !== 'tree' || matches[0]?.mode !== '040000')
        throw new Error('Selected GitHub project directory unavailable');
      tree = shaOf(matches[0].sha);
    }
  }
  const result = record(await read('/git/trees/' + tree + '?recursive=1', 4 * 1024 * 1024));
  if (result.truncated !== false || !Array.isArray(result.tree) || result.tree.length > 4096)
    throw new Error('Incomplete or oversized GitHub Python source tree');
  const files: BlobEntry[] = [];
  const names = new Set<string>();
  let total = 0;
  for (const item of result.tree) {
    const entry = record(item);
    const name = entry.path;
    if (typeof name !== 'string' || !validPythonSourcePath(name) || names.has(name))
      throw new Error('Unsupported or duplicate GitHub Python source path');
    names.add(name);
    if (entry.type === 'tree' && entry.mode === '040000') continue;
    if (
      entry.type !== 'blob' ||
      !['100644', '100755'].includes(String(entry.mode)) ||
      typeof entry.size !== 'number' ||
      !Number.isSafeInteger(entry.size) ||
      entry.size < 0 ||
      entry.size > MAX_FILE
    )
      throw new Error('Unsupported GitHub Python source entry');
    total += entry.size;
    if (total > MAX_TOTAL || files.length >= MAX_FILES)
      throw new Error('GitHub Python source exceeds budget');
    files.push({ path: name, sha: shaOf(entry.sha), size: entry.size });
  }
  if (!files.length) throw new Error('Empty GitHub Python source');
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

async function blob(input: PinnedReader, entry: BlobEntry): Promise<Buffer> {
  const limit = Math.ceil(entry.size / 3) * 4 * 2 + 4096;
  const value = record(await input.read('/git/blobs/' + entry.sha, limit));
  if (
    value.sha !== entry.sha ||
    value.size !== entry.size ||
    value.encoding !== 'base64' ||
    typeof value.content !== 'string'
  )
    throw new Error('GitHub Python blob identity mismatch');
  const encoded = value.content.replace(/\s+/g, '');
  const bytes = Buffer.from(encoded, 'base64');
  if (
    bytes.length !== entry.size ||
    bytes.toString('base64') !== encoded ||
    createHash('sha1')
      .update('blob ' + bytes.length + '\0')
      .update(bytes)
      .digest('hex') !== entry.sha
  )
    throw new Error('GitHub Python blob content mismatch');
  return bytes;
}

async function manifest(input: PinnedReader, entries: BlobEntry[], name: string) {
  const entry = entries.find((file) => file.path === name);
  if (!entry) return undefined;
  if (entry.size > 65536) throw new Error('GitHub Python npm manifest too large');
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await blob(input, entry)));
}

export async function reviewPinnedPythonSource(input: PinnedReader) {
  const entries = await listing(input);
  const paths = entries.map((entry) => entry.path);
  const rootPackage = await manifest(input, entries, 'package.json');
  const plan = suggestPythonSourcePlan(paths, rootPackage);
  const frontendPackage = plan?.frontend
    ? await manifest(input, entries, plan.frontend.directory + '/package.json')
    : undefined;
  const build: unknown = frontendPackage?.scripts?.build;
  const lockEntry = plan?.frontend?.npmLock
    ? entries.find((file) => file.path === plan.frontend!.directory + '/package-lock.json')
    : undefined;
  let frontendCommands: Record<string, string> | null = null;
  if (lockEntry && lockEntry.size <= 512 * 1024 && typeof build === 'string') {
    const bytes = await blob(input, lockEntry);
    try {
      const lock: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      frontendCommands = suggestPythonFrontendCommands(frontendPackage, lock);
    } catch {
      // A malformed lock cannot supply suggestions; preparation still requires review.
    }
  }
  let httpSuggestions: ReturnType<typeof suggestPythonHttpSettings> = null;
  if (plan?.entrypoint) {
    const wanted = new Set(pythonHttpHintPaths(plan.entrypoint));
    const selected = entries.filter((entry) => wanted.has(entry.path));
    if (
      selected.every((entry) => entry.size <= 64 * 1024) &&
      selected.reduce((sum, entry) => sum + entry.size, 0) <= 256 * 1024
    ) {
      const sources: string[] = [];
      for (const entry of selected) {
        const bytes = await blob(input, entry);
        try {
          sources.push(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
        } catch {
          sources.length = 0;
          break;
        }
      }
      httpSuggestions = suggestPythonHttpSettings(sources);
    }
  }
  const requirements = entries.find((entry) => entry.path === plan?.requirementsFile);
  let guestPackageSuggestions: string[] = [];
  if (requirements && requirements.size <= 64 * 1024) {
    const bytes = await blob(input, requirements);
    try {
      guestPackageSuggestions = suggestPythonGuestPackages(
        new TextDecoder('utf-8', { fatal: true }).decode(bytes),
      );
    } catch {
      // Unrecognized requirements cannot supply guest-package hints.
    }
  }
  return {
    repository: input.repository,
    commit: input.commit,
    directory: input.directory,
    paths,
    bytes: entries.reduce((sum, entry) => sum + entry.size, 0),
    plan,
    frontendBuild: typeof build === 'string' && build.length <= 4096 ? build : null,
    frontendCommands,
    httpSuggestions,
    guestPackageSuggestions,
  };
}

/** Internal byte envelope for the project store. Download only after review.
 * Bound concurrent reads and drain in-flight work before surfacing a failure.
 */
export async function readPinnedPythonSource(input: PinnedReader) {
  const entries = await listing(input);
  const files: Record<string, Buffer> = Object.create(null);
  for (let index = 0; index < entries.length; index += 8) {
    const group = entries.slice(index, index + 8);
    const results = await Promise.allSettled(group.map((entry) => blob(input, entry)));
    for (const [offset, result] of results.entries()) {
      if (result.status === 'rejected') throw result.reason;
      files[group[offset]!.path] = result.value;
    }
  }
  return {
    repository: input.repository,
    commit: input.commit,
    directory: input.directory,
    files,
  };
}

/** Disk-backed pinned source, valid only during the owned artifact callback. */
export interface VerifiedPythonSourceArtifact {
  repository: string;
  commit: string;
  directory: string;
  artifact: VerifiedSourceArtifact;
  entries: ReadonlyArray<{ name: string; relative: string }>;
}

export async function withPinnedPythonArtifact<T>(
  input: PinnedReader,
  stagingRoot: string,
  consume: (source: VerifiedPythonSourceArtifact) => T | Promise<T>,
): Promise<T> {
  const inventory = await listing(input);
  const entries = inventory.map((file, index) =>
    Object.freeze({ name: file.path, relative: 'file-' + index }),
  );
  const files = entries.map((entry, index) => ({
    relative: entry.relative,
    bytes: inventory[index]!.size,
  }));
  const byRelative = new Map(entries.map((entry, index) => [entry.relative, inventory[index]!]));
  return withStagedSourceArtifact(
    stagingRoot,
    files,
    {
      maxFiles: MAX_FILES,
      maxFileBytes: MAX_FILE,
      maxTotalBytes: MAX_TOTAL,
      maxPathBytes: 32,
      maxDepth: 1,
    },
    async function* (entry) {
      const file = byRelative.get(entry.relative);
      if (!file) throw new RangeError('Python artifact source entry missing');
      yield await blob(input, file);
    },
    (artifact) =>
      consume(
        Object.freeze({
          repository: input.repository,
          commit: input.commit,
          directory: input.directory,
          artifact,
          entries: Object.freeze(entries),
        }),
      ),
  );
}
