import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { parseNodeDirectEntrypoint } from '../../shared/node-dependency-plan.ts';
import {
  NODE_ENTRY_SOURCE_BYTES,
  NODE_EXTRA_SOURCE_BYTES,
  NODE_ASSET_SOURCE_BYTES,
} from '../../shared/node-source-capacity.ts';
import { apiJson, repositoryParts, commitTree, projectTree, record } from './node-github-source.ts';
import {
  NodeProjectHost,
  NODE_ARTIFACT_BUDGET,
  validNodeExtraPath,
  validNodeAssetPath,
} from './node-project-host.ts';
import { validatedEntries, withStagedSourceArtifact } from './hosting-source-artifact.ts';

type GitHubArtifactFile = { relative: string; bytes: number; gitSha: string };
const SHAS = /^[a-f0-9]{40}$/;
const MANIFEST_FILES = ['package.json', 'package-lock.json'];
const rootConfig = /^(?:index\.html|vite\.config\.|tsconfig|postcss\.config|tailwind\.config)/;
const sha256 = (bytes: string) => createHash('sha256').update(bytes).digest('hex');

function pathLimit(name: string, entrypoint: string) {
  if (name === entrypoint) return NODE_ENTRY_SOURCE_BYTES;
  if (MANIFEST_FILES.includes(name)) return NODE_ARTIFACT_BUDGET.maxFileBytes;
  if (validNodeAssetPath(name)) return NODE_ASSET_SOURCE_BYTES;
  if (validNodeExtraPath(name)) return NODE_EXTRA_SOURCE_BYTES;
  throw new RangeError('Unsupported GitHub artifact path');
}

async function listTree(base: string, tree: string, get: typeof fetch) {
  const data = record(await apiJson(base + '/git/trees/' + tree, 256 * 1024, get));
  if (data.truncated !== false || !Array.isArray(data.tree) || data.tree.length > 1200)
    throw new RangeError('GitHub artifact inventory incomplete');
  const seen = new Set<string>();
  return data.tree.map((raw) => {
    const item = record(raw);
    if (
      typeof item.path !== 'string' ||
      !item.path ||
      item.path.includes('/') ||
      seen.has(item.path)
    )
      throw new RangeError('Invalid or duplicate GitHub tree entry');
    seen.add(item.path);
    return item;
  });
}

function blobIdentity(item: Record<string, unknown>, relative: string, entrypoint: string) {
  if (
    item.type !== 'blob' ||
    !['100644', '100755'].includes(String(item.mode)) ||
    typeof item.sha !== 'string' ||
    !SHAS.test(item.sha) ||
    typeof item.size !== 'number' ||
    !Number.isSafeInteger(item.size) ||
    item.size < 1 ||
    item.size > pathLimit(relative, entrypoint)
  )
    throw new RangeError('Unsupported GitHub artifact file');
  return { relative, bytes: item.size, gitSha: item.sha };
}

export async function reviewPinnedGitHubNodeArtifact(
  repository: unknown,
  commit: unknown,
  directory: unknown,
  get: typeof fetch,
) {
  const { owner, name } = repositoryParts(repository);
  if (typeof commit !== 'string' || !SHAS.test(commit))
    throw new RangeError('GitHub commit SHA is invalid');
  if (
    typeof directory !== 'string' ||
    directory.length > 512 ||
    (directory &&
      !directory.split('/').every((part) => /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,79}$/.test(part)))
  )
    throw new RangeError('Invalid GitHub project directory');
  const base = 'https://api.github.com/repos/' + owner + '/' + name;
  const info = record(await apiJson(base + '/commits/' + commit, 64000, get));
  if (info.sha !== commit) throw new RangeError('GitHub commit identity mismatch');
  const tree = await projectTree(base, commitTree(info), directory, get, false, 'artifact');
  const rootEntries = await listTree(base, tree, get);
  const manifestItem = rootEntries.find((item) => item.path === 'package.json');
  if (!manifestItem) throw new RangeError('Missing GitHub artifact root file');
  const manifestFile = blobIdentity(manifestItem, 'package.json', '');
  const manifestBytes = await readBlob(base, manifestFile, get);
  let pkg: { scripts?: { start?: unknown } } | null;
  try {
    pkg = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(manifestBytes));
  } catch {
    throw new RangeError('Invalid GitHub artifact package.json');
  }
  const reviewedEntrypoint = parseNodeDirectEntrypoint(pkg?.scripts?.start);
  if (!reviewedEntrypoint)
    throw new RangeError('GitHub artifact requires one reviewed direct root Node entrypoint');
  const entrypoint: string = reviewedEntrypoint;
  const rootFiles = [...MANIFEST_FILES, entrypoint];
  const files: GitHubArtifactFile[] = [];
  let visited = 0;
  let bytes = 0;
  async function walk(treeSha: string, prefix: string, depth: number) {
    if (++visited > NODE_ARTIFACT_BUDGET.maxFiles || depth > NODE_ARTIFACT_BUDGET.maxDepth)
      throw new RangeError('GitHub artifact directory budget exceeded');
    for (const item of prefix ? await listTree(base, treeSha, get) : rootEntries) {
      const leaf = String(item.path);
      const relative = prefix + leaf;
      const inScope =
        prefix !== '' ||
        rootFiles.includes(leaf) ||
        leaf === 'src' ||
        leaf === 'public' ||
        rootConfig.test(leaf);
      if (!inScope) continue;
      if (item.type === 'tree') {
        if (
          item.mode !== '040000' ||
          typeof item.sha !== 'string' ||
          !SHAS.test(item.sha) ||
          !/^[A-Za-z0-9_-]+$/.test(leaf) ||
          (!prefix && leaf !== 'src' && leaf !== 'public')
        )
          throw new RangeError('Unsupported GitHub artifact directory');
        await walk(item.sha, relative + '/', depth + 1);
        continue;
      }
      const file = blobIdentity(item, relative, entrypoint);
      bytes += file.bytes;
      files.push(file);
      if (
        files.length > NODE_ARTIFACT_BUDGET.maxFiles ||
        bytes > NODE_ARTIFACT_BUDGET.maxTotalBytes
      )
        throw new RangeError('GitHub artifact payload exceeds budget');
    }
  }
  await walk(tree, '', 0);
  for (const root of rootFiles)
    if (!files.some((file) => file.relative === root))
      throw new RangeError('Missing GitHub artifact root file');
  files.sort((a, b) => (a.relative < b.relative ? -1 : a.relative > b.relative ? 1 : 0));
  validatedEntries(files, NODE_ARTIFACT_BUDGET);
  const inventory = { repository: owner + '/' + name, commit, directory, files, bytes };
  return { ...inventory, inventoryDigest: sha256(JSON.stringify(inventory)) };
}

async function readBlob(base: string, file: GitHubArtifactFile, get: typeof fetch) {
  const blob = record(
    await apiJson(
      base + '/git/blobs/' + file.gitSha,
      Math.ceil(file.bytes / 3) * 4 + Math.ceil(file.bytes / 45) * 2 + 4096,
      get,
    ),
  );
  if (
    blob.sha !== file.gitSha ||
    blob.size !== file.bytes ||
    blob.encoding !== 'base64' ||
    typeof blob.content !== 'string'
  )
    throw new RangeError('GitHub artifact blob identity mismatch');
  const encoded = blob.content.replace(/\s+/g, '');
  const bytes = Buffer.from(encoded, 'base64');
  if (
    bytes.length !== file.bytes ||
    bytes.toString('base64') !== encoded ||
    createHash('sha1')
      .update('blob ' + bytes.length + '\0')
      .update(bytes)
      .digest('hex') !== file.gitSha
  )
    throw new RangeError('GitHub artifact blob bytes mismatch');
  return bytes;
}

/** Stage strictly reviewed pinned inventory, never run it. No large JSON source roundtrip. */
export async function stagePinnedGitHubNodeArtifact(
  projects: NodeProjectHost,
  stagingRoot: string,
  id: string,
  expectedCandidate: string | null,
  expectedRevision: number,
  selection: { repository: unknown; commit: unknown; directory: unknown; inventoryDigest: unknown },
  get: typeof fetch,
  commit: import('./mutation-queue.ts').MutationSerializer = async (job) => job(),
) {
  const reviewed = await reviewPinnedGitHubNodeArtifact(
    selection.repository,
    selection.commit,
    selection.directory,
    get,
  );
  if (selection.inventoryDigest !== reviewed.inventoryDigest)
    throw new RangeError('GitHub artifact inventory changed; review again');
  const byName = new Map(reviewed.files.map((file) => [file.relative, file]));
  const base = 'https://api.github.com/repos/' + reviewed.repository;
  return withStagedSourceArtifact(
    stagingRoot,
    reviewed.files,
    NODE_ARTIFACT_BUDGET,
    async function* (entry) {
      yield await readBlob(base, byName.get(entry.relative)!, get);
    },
    (artifact) =>
      commit(() => projects.stageArtifact(id, artifact, expectedCandidate, expectedRevision)),
  );
}
