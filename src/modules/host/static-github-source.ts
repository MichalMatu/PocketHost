import { createHash } from 'node:crypto';
import {
  assetName,
  assertNoStaticPathConflicts,
  MAX_SITE_BYTES,
  MAX_SITE_FILES,
  MAX_SITE_FILE_BYTES,
} from '../../shared/static-site-assets.ts';
import type { FleetFile } from './site-fleet-contract.ts';
import {
  withStagedSourceArtifact,
  type VerifiedSourceArtifact,
} from './hosting-source-artifact.ts';

const SHA = /^[a-f0-9]{40}$/;
const MAX_TREE_ENTRIES = 600;

type ReadGitHub = (path: string, maximumBytes: number) => Promise<unknown>;
type Asset = { name: string; sha: string; bytes: number };
export type PinnedStaticSelection = {
  repository: string;
  commit: string;
  directory: string;
};

function record(raw: unknown) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new RangeError('Unexpected GitHub static source response');
  return raw as Record<string, unknown>;
}
function shaOf(raw: unknown): string {
  if (typeof raw !== 'string' || !SHA.test(raw)) throw new RangeError('Invalid Git object');
  return raw;
}
function treeRows(raw: unknown, treeSha: string) {
  const tree = record(raw);
  if (
    tree.sha !== treeSha ||
    tree.truncated !== false ||
    !Array.isArray(tree.tree) ||
    tree.tree.length > MAX_TREE_ENTRIES
  )
    throw new RangeError('GitHub static tree is incomplete or too large');
  return tree.tree.map(record);
}

async function listStaticAssets(selection: PinnedStaticSelection, read: ReadGitHub) {
  const commit = shaOf(selection.commit);
  const object = record(await read('/commits/' + commit, 1024 * 1024));
  if (object.sha !== commit) throw new RangeError('GitHub source revision changed');
  let tree = shaOf(record(record(object.commit).tree).sha);
  if (selection.directory) {
    const parts = selection.directory.split('/');
    if (
      parts.length > 12 ||
      selection.directory.length > 256 ||
      parts.some(
        (part) =>
          !part ||
          part === '.' ||
          part === '..' ||
          [...part].some((char) => char.charCodeAt(0) < 32 || char === '\\'),
      )
    )
      throw new RangeError('Invalid GitHub static directory');
    for (const part of parts) {
      const row = treeRows(await read('/git/trees/' + tree, 1024 * 1024), tree).filter(
        (entry) => entry.path === part,
      );
      if (row.length !== 1 || row[0]?.type !== 'tree' || row[0]?.mode !== '040000')
        throw new RangeError('GitHub static directory unavailable');
      tree = shaOf(row[0].sha);
    }
  }
  const rows = treeRows(await read('/git/trees/' + tree + '?recursive=1', 1024 * 1024), tree);
  const files: Asset[] = [];
  const names = new Set<string>();
  const allPaths = new Set<string>();
  let totalBytes = 0;
  let excludedCount = 0;
  for (const entry of rows) {
    if (typeof entry.path !== 'string' || allPaths.has(entry.path.toLowerCase()))
      throw new RangeError('Invalid or duplicate GitHub static path');
    allPaths.add(entry.path.toLowerCase());
    if (entry.type === 'tree' && entry.mode === '040000') continue;
    if (entry.type !== 'blob' || !['100644', '100755'].includes(String(entry.mode)))
      throw new RangeError('GitHub static source has links, submodules or unsupported entries');

    let name: string;
    try {
      name = assetName(entry.path);
    } catch {
      excludedCount++;
      continue;
    }
    const bytes = entry.size;
    if (
      typeof bytes !== 'number' ||
      !Number.isSafeInteger(bytes) ||
      bytes < 0 ||
      bytes > MAX_SITE_FILE_BYTES
    )
      throw new RangeError('GitHub static asset exceeds the per-file limit');
    totalBytes += bytes;
    if (totalBytes > MAX_SITE_BYTES || files.length >= MAX_SITE_FILES)
      throw new RangeError('GitHub static bundle exceeds the hosting limits');
    files.push({ name, sha: shaOf(entry.sha), bytes });
    names.add(name.toLowerCase());
  }
  assertNoStaticPathConflicts(names);
  if (!files.some((file) => file.name === 'index.html' && file.bytes > 0))
    throw new RangeError('Choose a directory with a nonempty index.html');
  files.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
  const digest = createHash('sha256')
    .update(
      JSON.stringify([
        selection.repository,
        selection.commit,
        selection.directory,
        files,
        excludedCount,
      ]),
    )
    .digest('hex');
  return { files, totalBytes, excludedCount, digest };
}

export async function reviewPinnedStaticSource(selection: PinnedStaticSelection, read: ReadGitHub) {
  const { files, totalBytes, excludedCount, digest } = await listStaticAssets(selection, read);
  return {
    selection,
    files: files.map(({ name, bytes }) => ({ name, bytes })),
    totalBytes,
    excludedCount,
    digest,
  };
}

async function readStaticBlob(read: ReadGitHub, file: Asset): Promise<FleetFile> {
  const raw = record(await read('/git/blobs/' + file.sha, Math.ceil(file.bytes / 3) * 8 + 4096));
  if (
    raw.sha !== file.sha ||
    raw.size !== file.bytes ||
    raw.encoding !== 'base64' ||
    typeof raw.content !== 'string'
  )
    throw new RangeError('GitHub static blob metadata mismatch');
  const base64 = raw.content.replace(/\s+/g, '');
  const bytes = Buffer.from(base64, 'base64');
  if (
    bytes.length !== file.bytes ||
    bytes.toString('base64') !== base64 ||
    createHash('sha1')
      .update('blob ' + bytes.length + '\0')
      .update(bytes)
      .digest('hex') !== file.sha
  )
    throw new RangeError('GitHub static blob bytes do not match review');
  return { name: file.name, bytes };
}

export async function readPinnedStaticSource(
  selection: PinnedStaticSelection,
  expectedDigest: string,
  read: ReadGitHub,
) {
  const inventory = await listStaticAssets(selection, read);
  if (inventory.digest !== expectedDigest)
    throw new RangeError('Static source review changed; review before importing');
  const files: FleetFile[] = [];
  for (let index = 0; index < inventory.files.length; index += 4) {
    const group = inventory.files.slice(index, index + 4);
    const results = await Promise.allSettled(group.map((file) => readStaticBlob(read, file)));
    for (const result of results) {
      if (result.status === 'rejected') throw result.reason;
      files.push(result.value);
    }
  }
  return files;
}

/** Existing Static policy permits Unicode and spaces. Use private opaque spool
 * names, then carry reviewed original names separately; never reinterpret an
 * admitted Static asset as a Node artifact path or change either policy. */
export interface VerifiedStaticSourceArtifact {
  artifact: VerifiedSourceArtifact;
  assets: ReadonlyArray<{ name: string; relative: string }>;
}

export async function withPinnedStaticArtifact<T>(
  selection: PinnedStaticSelection,
  expectedDigest: string,
  read: ReadGitHub,
  stagingRoot: string,
  consume: (source: VerifiedStaticSourceArtifact) => T | Promise<T>,
): Promise<T> {
  const inventory = await listStaticAssets(selection, read);
  if (inventory.digest !== expectedDigest)
    throw new RangeError('Static source review changed; review before importing');
  const assets = inventory.files.map((file, index) =>
    Object.freeze({ name: file.name, relative: 'asset-' + index }),
  );
  const files = assets.map((asset, index) => ({
    relative: asset.relative,
    bytes: inventory.files[index]!.bytes,
  }));
  const byRelative = new Map(
    assets.map((asset, index) => [asset.relative, inventory.files[index]!]),
  );
  return withStagedSourceArtifact(
    stagingRoot,
    files,
    {
      maxFiles: MAX_SITE_FILES,
      maxFileBytes: MAX_SITE_FILE_BYTES,
      maxTotalBytes: MAX_SITE_BYTES,
      maxPathBytes: 32,
      maxDepth: 1,
    },
    async function* (entry) {
      const file = byRelative.get(entry.relative);
      if (!file) throw new RangeError('Static artifact source entry missing');
      yield (await readStaticBlob(read, file)).bytes;
    },
    (artifact) => consume(Object.freeze({ artifact, assets: Object.freeze(assets) })),
  );
}
