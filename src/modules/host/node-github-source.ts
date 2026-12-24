import {
  NODE_ENTRY_SOURCE_BYTES,
  NODE_EXTRA_SOURCE_BYTES,
  NODE_EXTRA_SOURCE_TOTAL_BYTES,
  NODE_ASSET_SOURCE_BYTES,
  NODE_SOURCE_ENVELOPE_BYTES,
  nodeSourceEnvelopeBytes,
} from '../../shared/node-source-capacity.ts';
import { Buffer } from 'node:buffer';
import {
  planNodeDependencies,
  type NodeDependencyPlan,
} from '../../shared/node-dependency-plan.ts';
import { validNodeExtraPath, validNodeAssetPath, decodeNodeAsset } from './node-project-host.ts';

const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37})$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;
const REF = /^[A-Za-z0-9._/-]{1,100}$/;
const SHA = /^[a-f0-9]{40}$/;
const FILES = ['package.json', 'package-lock.json', 'server.mjs'] as const;
const MAX_SOURCE = NODE_ENTRY_SOURCE_BYTES;
const MAX_TOTAL = NODE_SOURCE_ENVELOPE_BYTES;
const MAX_ASSETS = 12;
const MAX_ASSET_BYTES = NODE_ASSET_SOURCE_BYTES;
const MAX_ASSET_TOTAL = 512 * 1024;
const MAX_EXTRAS = 32;
const MAX_EXTRA_BYTES = NODE_EXTRA_SOURCE_TOTAL_BYTES;

/** Only a public GitHub API origin; redirects, caller URLs and credentials are forbidden. */
export function repositoryParts(value: unknown): { owner: string; name: string } {
  if (typeof value !== 'string' || value.length > 150 || value.trim() !== value)
    throw new RangeError('Invalid public GitHub repository');
  const [owner, name, extra] = value.split('/');
  if (
    !owner ||
    !name ||
    extra !== undefined ||
    !OWNER.test(owner) ||
    !REPO.test(name) ||
    name === '.' ||
    name === '..' ||
    name.startsWith('.') ||
    name.endsWith('.git')
  ) {
    throw new RangeError('Use a public GitHub repository as owner/repository');
  }
  return { owner, name };
}

export async function apiJson(url: string, limit: number, get: typeof fetch): Promise<unknown> {
  const response = await get(url, {
    method: 'GET',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(9000),
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'PocketHost-Node-Source-Preview',
    },
  });
  if (response.status === 404) throw new RangeError('Public GitHub repository or file not found');
  if (response.status === 403 || response.status === 429)
    throw new Error('GitHub API unavailable or rate-limited');
  if (!response.ok || !response.body) throw new Error('GitHub source request failed');
  const claimed = response.headers.get('content-length');
  if (claimed !== null && (!/^\d+$/.test(claimed) || Number(claimed) > limit))
    throw new RangeError('GitHub source response exceeds limit');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > limit) throw new RangeError('GitHub source response exceeds limit');
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return JSON.parse(Buffer.concat(chunks, size).toString('utf8')) as unknown;
  } catch {
    throw new RangeError('Invalid GitHub source response');
  }
}

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new RangeError('Invalid GitHub metadata');
  return value as Record<string, unknown>;
}

function sourceText(value: unknown, name: string, remotePath = name): string {
  const data = record(value);
  if (
    data.type !== 'file' ||
    data.name !== name.split('/').at(-1) ||
    data.path !== remotePath ||
    data.encoding !== 'base64' ||
    typeof data.content !== 'string'
  )
    throw new RangeError('GitHub source is not a regular root file');
  const encoded = data.content.replace(/\s+/g, '');
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))
    throw new RangeError('Invalid GitHub file encoding');
  const dataBytes = Buffer.from(encoded, 'base64');
  const maximum =
    name === 'server.mjs'
      ? MAX_SOURCE
      : validNodeExtraPath(name)
        ? NODE_EXTRA_SOURCE_BYTES
        : MAX_TOTAL;
  if (dataBytes.length < 1 || dataBytes.length > maximum)
    throw new RangeError('GitHub file exceeds source budget');
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(dataBytes);
  } catch {
    throw new RangeError('GitHub source must be UTF-8');
  }
}

function sourceAsset(value: unknown, name: string, remotePath = name): string {
  const data = record(value);
  if (
    data.type !== 'file' ||
    data.name !== name.split('/').at(-1) ||
    data.path !== remotePath ||
    data.encoding !== 'base64' ||
    typeof data.content !== 'string'
  )
    throw new RangeError('GitHub asset is not a regular source file');
  const encoded = data.content.replace(/\s+/g, '');
  return decodeNodeAsset(name, encoded).toString('base64');
}

export interface GitHubNodeSourcePreview {
  repository: string;
  commit: string;
  source: {
    packageJson: unknown;
    packageLock: unknown;
    serverSource: string;
    extraFiles?: Record<string, string>;
    assetFiles?: Record<string, string>;
  };
  plan: NodeDependencyPlan;
}

export interface GitHubNodeDraftPreview extends Omit<GitHubNodeSourcePreview, 'plan' | 'source'> {
  draftWithoutLock: true;
  plan: null;
  source: Omit<GitHubNodeSourcePreview['source'], 'packageLock'> & { packageLock: null };
}

/** Inspect only pinned public allowlisted files. Submodules and unknown formats
 * fail closed so a deployment never silently omits frontend resources.
 */
async function pinnedExtraFiles(
  base: string,
  treeSha: string,
  commit: string,
  get: typeof fetch,
  prefix = '',
): Promise<{ extraFiles: Record<string, string>; assetFiles: Record<string, string> }> {
  const treeData = record(
    await apiJson(base + '/git/trees/' + treeSha + '?recursive=1', 256 * 1024, get),
  );
  if (treeData.truncated !== false || !Array.isArray(treeData.tree) || treeData.tree.length > 1200)
    throw new RangeError('GitHub source tree is incomplete or too large');
  const relevant: string[] = [];
  const assets: string[] = [];
  for (const item of treeData.tree as unknown[]) {
    const entry = record(item);
    if (typeof entry.path !== 'string' || typeof entry.type !== 'string')
      throw new RangeError('Invalid GitHub source tree entry');
    const name = entry.path;
    if (
      name.startsWith('src/') ||
      name.startsWith('public/') ||
      validNodeExtraPath(name) ||
      /^(?:index\.html|vite\.config\.|tsconfig|postcss\.config|tailwind\.config)/.test(name)
    ) {
      if (entry.type === 'tree') continue;
      if (
        entry.type !== 'blob' ||
        !['100644', '100755'].includes(String(entry.mode)) ||
        !Number.isSafeInteger(entry.size) ||
        (entry.size as number) < 1
      )
        throw new RangeError('Unsupported GitHub frontend source file or binary asset');
      if (validNodeAssetPath(name)) {
        if ((entry.size as number) > MAX_ASSET_BYTES)
          throw new RangeError('GitHub binary asset exceeds 160 KiB');
        assets.push(name);
      } else {
        if (!validNodeExtraPath(name) || (entry.size as number) > NODE_EXTRA_SOURCE_BYTES)
          throw new RangeError('Unsupported GitHub frontend source file or binary asset');
        relevant.push(name);
      }
    }
  }
  const names = [...new Set(relevant)].sort();
  if (names.length !== relevant.length || names.length > MAX_EXTRAS)
    throw new RangeError('GitHub frontend file budget exceeded');
  const assetNames = [...new Set(assets)].sort();
  if (assetNames.length !== assets.length || assetNames.length > MAX_ASSETS)
    throw new RangeError('GitHub binary asset budget exceeded');
  const extras: Record<string, string> = {};
  const assetFiles: Record<string, string> = {};
  let bytes = 0;
  for (const name of names) {
    const body = await apiJson(
      base +
        '/contents/' +
        (prefix + name).split('/').map(encodeURIComponent).join('/') +
        '?ref=' +
        commit,
      NODE_EXTRA_SOURCE_BYTES * 2 + 4096,
      get,
    );
    const source = sourceText(body, name, prefix + name);
    bytes += Buffer.byteLength(name) + Buffer.byteLength(source);
    if (bytes > MAX_EXTRA_BYTES) throw new RangeError('GitHub frontend source exceeds 192 KiB');
    extras[name] = source;
  }
  let assetBytes = 0;
  for (const name of assetNames) {
    const body = await apiJson(
      base +
        '/contents/' +
        (prefix + name).split('/').map(encodeURIComponent).join('/') +
        '?ref=' +
        commit,
      280000,
      get,
    );
    const encoded = sourceAsset(body, name, prefix + name);
    assetBytes += Buffer.byteLength(encoded, 'base64');
    if (assetBytes > MAX_ASSET_TOTAL) throw new RangeError('GitHub binary assets exceed 512 KB');
    assetFiles[name] = encoded;
  }
  return { extraFiles: extras, assetFiles };
}

/** Inspect a public repository's pinned default-branch commit. */
export async function previewPublicGitHubNodeSource(
  repository: unknown,
  get: typeof fetch = fetch,
): Promise<GitHubNodeSourcePreview | GitHubNodeDraftPreview> {
  const { owner, name } = repositoryParts(repository);
  const base = 'https://api.github.com/repos/' + owner + '/' + name;
  const info = record(await apiJson(base, 32000, get));
  if (
    info.private !== false ||
    info.full_name !== owner + '/' + name ||
    typeof info.default_branch !== 'string' ||
    !REF.test(info.default_branch) ||
    info.default_branch.includes('..') ||
    info.default_branch.startsWith('/') ||
    info.default_branch.endsWith('/')
  )
    throw new RangeError(
      'Only public GitHub repositories with a valid default branch are supported',
    );
  const commitInfo = record(
    await apiJson(base + '/commits/' + encodeURIComponent(info.default_branch), 64000, get),
  );
  if (typeof commitInfo.sha !== 'string' || !SHA.test(commitInfo.sha))
    throw new RangeError('GitHub commit SHA is invalid');
  const commit = commitInfo.sha;
  return readPinnedNodeSource(owner + '/' + name, base, commit, commitInfo, get);
}

export function commitTree(info: Record<string, unknown>): string {
  const tree = record(record(info.commit).tree);
  if (typeof tree.sha !== 'string' || !SHA.test(tree.sha))
    throw new RangeError('GitHub source tree SHA is invalid');
  return tree.sha;
}

/** Resolve one exact project directory without downloading a repository archive. */
export async function projectTree(
  base: string,
  root: string,
  directory: string,
  get: typeof fetch,
  draftWithoutLock: boolean,
  mode: 'legacy' | 'artifact' = 'legacy',
) {
  if (mode === 'artifact' && draftWithoutLock)
    throw new RangeError('Resolve the npm lock before reviewing an artifact');
  let sha = root;
  for (const part of directory ? directory.split('/') : []) {
    const data = record(await apiJson(base + '/git/trees/' + sha, 256 * 1024, get));
    if (data.truncated !== false || !Array.isArray(data.tree) || data.tree.length > 1200)
      throw new RangeError('GitHub project tree is incomplete or too large');
    const entries = data.tree.map(record).filter((entry) => entry.path === part);
    const entry = entries[0];
    if (
      entries.length !== 1 ||
      !entry ||
      entry.type !== 'tree' ||
      entry.mode !== '040000' ||
      typeof entry.sha !== 'string' ||
      !SHA.test(entry.sha)
    )
      throw new RangeError('GitHub project directory not found');
    sha = entry.sha;
  }
  const data = record(await apiJson(base + '/git/trees/' + sha, 256 * 1024, get));
  if (data.truncated !== false || !Array.isArray(data.tree) || data.tree.length > 1200)
    throw new RangeError('GitHub project tree is incomplete or too large');
  const entries = data.tree.map(record);
  if (
    draftWithoutLock &&
    entries.some((entry) =>
      [
        'package-lock.json',
        'npm-shrinkwrap.json',
        'pnpm-lock.yaml',
        'yarn.lock',
        'bun.lock',
        'bun.lockb',
      ].includes(String(entry.path)),
    )
  )
    throw new RangeError('Missing-lock draft cannot replace an existing package manager lock');
  // Compact artifact review separately attests its direct entrypoint from the
  // pinned manifest; legacy callers retain the fixed server.mjs contract.
  const required = mode === 'artifact' ? ['package.json', 'package-lock.json'] : FILES;
  for (const file of required) {
    if (draftWithoutLock && file === 'package-lock.json') continue;
    const matches = entries.filter((entry) => entry.path === file);
    const entry = matches[0];
    if (
      matches.length !== 1 ||
      !entry ||
      entry.type !== 'blob' ||
      !['100644', '100755'].includes(String(entry.mode))
    )
      throw new RangeError(
        mode === 'artifact'
          ? 'GitHub artifact requires regular manifest and lockfile'
          : 'GitHub project requires regular manifest, lockfile and entrypoint',
      );
  }
  return sha;
}

/** Authenticated callers provide a host-owned fetch; no credentials in the result. */
export async function previewPinnedGitHubNodeSource(
  repository: unknown,
  commit: unknown,
  directory: unknown,
  get: typeof fetch,
  draftWithoutLock = false,
): Promise<(GitHubNodeSourcePreview | GitHubNodeDraftPreview) & { directory: string }> {
  const { owner, name } = repositoryParts(repository);
  if (typeof commit !== 'string' || !SHA.test(commit))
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
  const tree = await projectTree(base, commitTree(info), directory, get, draftWithoutLock);
  return {
    ...(await readPinnedNodeSource(
      owner + '/' + name,
      base,
      commit,
      info,
      get,
      directory,
      tree,
      draftWithoutLock,
    )),
    directory,
  };
}

async function readPinnedNodeSource(
  repository: string,
  base: string,
  commit: string,
  commitInfo: Record<string, unknown>,
  get: typeof fetch,
  directory = '',
  selectedTree?: string,
  draftWithoutLock = false,
): Promise<GitHubNodeSourcePreview | GitHubNodeDraftPreview> {
  const prefix = directory ? directory + '/' : '';
  const texts: string[] = [];
  let total = 0;
  for (const file of FILES) {
    if (draftWithoutLock && file === 'package-lock.json') {
      texts.push('null');
      continue;
    }
    const remotePath = prefix + file;
    const data = await apiJson(
      base +
        '/contents/' +
        remotePath.split('/').map(encodeURIComponent).join('/') +
        '?ref=' +
        commit,
      520000,
      get,
    );
    const contents = sourceText(data, file, remotePath);
    total += Buffer.byteLength(contents);
    if (total > MAX_TOTAL) throw new RangeError('GitHub Node source exceeds total budget');
    texts.push(contents);
  }
  const [manifest, lock, serverSource] = texts;
  if (manifest === undefined || lock === undefined || serverSource === undefined)
    throw new RangeError('Missing GitHub Node source file');
  let packageJson: unknown;
  let packageLock: unknown;
  try {
    packageJson = JSON.parse(manifest);
    packageLock = JSON.parse(lock);
  } catch {
    throw new RangeError('Invalid GitHub Node manifest or lockfile');
  }
  const pkg = record(packageJson);
  if (
    draftWithoutLock &&
    pkg.packageManager !== undefined &&
    (typeof pkg.packageManager !== 'string' ||
      !/^npm@[0-9]+[.][0-9]+[.][0-9]+$/.test(pkg.packageManager))
  )
    throw new RangeError('Only ordinary npm missing-lock drafts are supported');
  const plan = draftWithoutLock ? null : planNodeDependencies(packageJson, packageLock);
  if ((packageJson as { scripts?: { start?: unknown } }).scripts?.start !== 'node server.mjs')
    throw new RangeError('GitHub Node entrypoint must be node server.mjs');
  if (!serverSource.trim() || serverSource.includes('\0'))
    throw new RangeError('Invalid GitHub Node source');
  // Runtime imports need pinned source files even without an npm build.
  // Skipping the tree would silently stage an incomplete runnable release.
  const tree = selectedTree ?? commitTree(commitInfo);
  const { extraFiles, assetFiles } = await pinnedExtraFiles(base, tree, commit, get, prefix);
  if (
    nodeSourceEnvelopeBytes(
      JSON.stringify(packageJson),
      JSON.stringify(packageLock),
      serverSource,
      extraFiles,
      assetFiles,
    ) > MAX_TOTAL
  )
    throw new RangeError('GitHub Node source exceeds total budget');
  const source = {
    packageJson,
    serverSource,
    ...(Object.keys(extraFiles).length ? { extraFiles } : {}),
    ...(Object.keys(assetFiles).length ? { assetFiles } : {}),
  };
  if (draftWithoutLock)
    return {
      repository,
      commit,
      source: { ...source, packageLock: null },
      plan: null,
      draftWithoutLock: true,
    };
  if (!plan) throw new Error('Missing Node dependency plan');
  return { repository, commit, source: { ...source, packageLock }, plan };
}
