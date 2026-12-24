import { parseNodeDirectEntrypoint } from '../../shared/node-dependency-plan.ts';
import { randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  unlinkSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeAtomicReplacement } from './atomic-replacement.ts';
import { analyzeProjectManifest } from './github-project-analysis.ts';
import { PYTHON_ROOT_SOURCE_MARKERS } from '../../shared/python-source-plan.ts';
import { previewPinnedGitHubNodeSource } from './node-github-source.ts';
import {
  reviewPinnedGitHubNodeArtifact,
  stagePinnedGitHubNodeArtifact,
} from './node-github-artifact.ts';
import type { NodeProjectHost } from './node-project-host.ts';
import {
  reviewPinnedPythonSource,
  readPinnedPythonSource,
  withPinnedPythonArtifact,
  type VerifiedPythonSourceArtifact,
} from './python-github-source.ts';
import {
  reviewPinnedStaticSource,
  readPinnedStaticSource,
  withPinnedStaticArtifact,
  type VerifiedStaticSourceArtifact,
} from './static-github-source.ts';
import { withSourceArtifactScratch } from './hosting-source-artifact.ts';

const API = 'https://api.github.com';
const TOKEN = /^github_pat_[A-Za-z0-9_]{20,240}$/;
const LOGIN = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const REPOSITORY = /^[A-Za-z0-9._-]{1,100}$/;
const SHA = /^[a-f0-9]{40}$/;
const PAGE_SIZE = 100;
const MAX_PAGES = 5;
const MARKERS = new Set([
  'package.json',
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'server.mjs',
  'index.html',
  ...PYTHON_ROOT_SOURCE_MARKERS,
  '.env.example',
]);

type Config = { token: string; login: string };

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('invalid-github-response');
  return value as Record<string, unknown>;
}

function tokenValue(value: unknown): string {
  if (typeof value !== 'string' || !TOKEN.test(value)) throw Error('invalid-github-token');
  return value;
}

function loginValue(value: unknown): string {
  if (typeof value !== 'string' || !LOGIN.test(value)) throw Error('invalid-github-login');
  return value;
}

function repositoryPath(value: unknown): string {
  if (typeof value !== 'string') throw Error('invalid-github-repository');
  const [owner, name, extra] = value.split('/');
  if (
    !owner ||
    !LOGIN.test(owner) ||
    !name ||
    !REPOSITORY.test(name) ||
    name === '.' ||
    name === '..' ||
    extra !== undefined
  )
    throw Error('invalid-github-repository');
  return '/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(name);
}

function commitValue(value: unknown): string {
  if (typeof value !== 'string' || !SHA.test(value)) throw Error('invalid-github-commit');
  return value;
}

function directoryValue(value: unknown): string {
  if (value === undefined || value === '') return '';
  if (
    typeof value !== 'string' ||
    value.length > 512 ||
    value
      .split('/')
      .some(
        (part) =>
          !part ||
          part === '.' ||
          part === '..' ||
          [...part].some((char) => char.charCodeAt(0) < 32 || char === '\\'),
      )
  )
    throw Error('invalid-github-directory');
  return value;
}

function missing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';
}

/** Read-only GitHub REST integration. No Git credential changes or source execution. */
export class GitHubAccountHost {
  private readonly file: string;
  private readonly directoryRoot: string;
  private readonly request: typeof fetch;
  constructor(
    directoryRoot = path.join(path.dirname(os.homedir()), 'pockethost-private'),
    request: typeof fetch = fetch,
  ) {
    this.directoryRoot = directoryRoot;
    this.request = request;
    this.file = path.join(directoryRoot, 'github-account.json');
  }

  private checkDirectory(create = false): void {
    if (create) {
      try {
        mkdirSync(this.directoryRoot, { mode: 0o700 });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
    }
    const info = lstatSync(this.directoryRoot);
    if (!info.isDirectory() || info.isSymbolicLink() || (info.mode & 0o077) !== 0)
      throw Error('github-storage-unavailable');
  }

  private load(): Config | null {
    let fd: number | undefined;
    try {
      this.checkDirectory();
      fd = openSync(this.file, constants.O_RDONLY | constants.O_NOFOLLOW);
      const info = fstatSync(fd);
      if (!info.isFile() || info.nlink !== 1 || (info.mode & 0o077) !== 0 || info.size > 4096)
        throw Error('github-storage-unavailable');
      const raw = record(JSON.parse(readFileSync(fd, 'utf8')));
      return { token: tokenValue(raw.token), login: loginValue(raw.login) };
    } catch (error) {
      if (missing(error)) return null;
      throw Error('github-storage-unavailable');
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  }

  status() {
    const current = this.load();
    return { configured: current !== null, login: current?.login ?? null };
  }

  private credential(): Config {
    const config = this.load();
    if (!config) throw Error('github-not-connected');
    return config;
  }

  private async json(route: string, token: string, signal: AbortSignal, limit = 2 * 1024 * 1024) {
    const url = new URL(API + route);
    if (url.origin !== API) throw Error('invalid-github-route');
    const response = await this.request(url, {
      method: 'GET',
      redirect: 'error',
      cache: 'no-store',
      signal,
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'PocketHost',
      },
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw Error('github-read-failed');
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > limit) throw Error('github-response-limit');
        chunks.push(chunk.value);
      }
    } finally {
      await reader.cancel();
    }
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return { value, next: /rel="next"/.test(response.headers.get('link') ?? '') };
  }

  private async list(route: string, token: string, signal: AbortSignal) {
    const items: unknown[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const separator = route.includes('?') ? '&' : '?';
      const result = await this.json(
        route + separator + 'per_page=' + PAGE_SIZE + '&page=' + page,
        token,
        signal,
      );
      if (!Array.isArray(result.value) || result.value.length > PAGE_SIZE)
        throw Error('invalid-github-list');
      items.push(...result.value);
      if (!result.next) return { items, complete: true };
    }
    return { items, complete: false };
  }

  private async inventory(token: string) {
    const signal = AbortSignal.timeout(20000);
    const user = record((await this.json('/user', token, signal)).value);
    const login = loginValue(user.login);
    const result = await this.list('/user/repos?sort=full_name', token, signal);
    const repositories = result.items.map((raw) => {
      const repo = record(raw);
      const name = repo.full_name;
      repositoryPath(name);
      if (typeof name !== 'string' || typeof repo.private !== 'boolean')
        throw Error('invalid-github-repository');
      return { name, private: repo.private };
    });
    return { configured: true, login, repositories, complete: result.complete };
  }

  async connect(value: unknown) {
    const token = tokenValue(value);
    const inventory = await this.inventory(token);
    this.load();
    this.checkDirectory(true);
    const tmp = path.join(this.directoryRoot, '.github-' + randomUUID());
    writeAtomicReplacement(
      tmp,
      this.file,
      JSON.stringify({ token, login: inventory.login }) + '\n',
    );
    return inventory;
  }

  async inspect() {
    const current = this.credential();
    const inventory = await this.inventory(current.token);
    if (inventory.login !== current.login) throw Error('github-account-changed');
    return inventory;
  }

  disconnect() {
    if (this.load()) unlinkSync(this.file);
    return this.status();
  }

  /** Host-only credential selection for Agent setup. Metadata is not proof of
   * Contents write authorization; the setup flow must verify a real branch write.
   * Do not return this object through the HTTP adapter or log it.
   */
  async agentRepositoryCredential(repository: unknown, scopedToken?: unknown) {
    const current = this.credential();
    const token = scopedToken === undefined ? current.token : tokenValue(scopedToken);
    const route = repositoryPath(repository);
    const signal = AbortSignal.timeout(20000);
    const user = record((await this.json('/user', token, signal)).value);
    if (loginValue(user.login) !== current.login) throw Error('github-account-changed');
    const remote = record((await this.json(route, token, signal)).value);
    if (
      remote.full_name !== repository ||
      remote.private !== true ||
      remote.archived !== false ||
      remote.disabled !== false
    )
      throw Error('agent-repository-not-verified-private');
    if (record(remote.permissions).push !== true) throw Error('agent-repository-write-unverified');
    return { repository: repository as string, token, login: current.login };
  }

  async branches(repository: unknown) {
    const { token } = this.credential();
    const route = repositoryPath(repository);
    const result = await this.list(route + '/branches', token, AbortSignal.timeout(20000));
    const branches = result.items.map((raw) => {
      const branch = record(raw);
      if (typeof branch.name !== 'string' || !branch.name || branch.name.length > 255)
        throw Error('invalid-github-branch');
      return { name: branch.name, commit: commitValue(record(branch.commit).sha) };
    });
    return { branches, complete: result.complete };
  }

  private nodeSourceGet(): typeof fetch {
    const { token } = this.credential();
    const signal = AbortSignal.timeout(60000);
    const authenticatedGet: typeof fetch = (input, init) => {
      if (typeof input !== 'string' || !input.startsWith(API + '/repos/'))
        throw Error('invalid-github-route');
      const url = new URL(input);
      if (url.origin !== API || init?.method !== 'GET' || init.redirect !== 'error')
        throw Error('invalid-github-route');
      const headers = new Headers(init.headers);
      headers.set('Authorization', 'Bearer ' + token);
      return this.request(url, {
        ...init,
        headers,
        signal: AbortSignal.any([signal, ...(init.signal ? [init.signal] : [])]),
      });
    };
    return authenticatedGet;
  }

  async previewNodeSource(
    repository: unknown,
    commit: unknown,
    directory: unknown,
    draftWithoutLock = false,
  ) {
    return previewPinnedGitHubNodeSource(
      repository,
      commit,
      directory,
      this.nodeSourceGet(),
      draftWithoutLock,
    );
  }

  async reviewNodeArtifact(repository: unknown, commit: unknown, directory: unknown) {
    return reviewPinnedGitHubNodeArtifact(repository, commit, directory, this.nodeSourceGet());
  }

  async stageNodeArtifact(
    projects: NodeProjectHost,
    stagingRoot: string,
    id: string,
    expectedCandidate: string | null,
    expectedRevision: number,
    selection: {
      repository: unknown;
      commit: unknown;
      directory: unknown;
      inventoryDigest: unknown;
    },
    commit?: import('./mutation-queue.ts').MutationSerializer,
  ) {
    return stagePinnedGitHubNodeArtifact(
      projects,
      stagingRoot,
      id,
      expectedCandidate,
      expectedRevision,
      selection,
      this.nodeSourceGet(),
      commit,
    );
  }

  private pinnedSourceReader(
    repository: unknown,
    commit: unknown,
    directory: unknown,
    timeout = 240000,
  ) {
    const { token } = this.credential();
    const route = repositoryPath(repository);
    const sha = commitValue(commit);
    const root = directoryValue(directory);
    const signal = AbortSignal.timeout(timeout);
    const read = async (suffix: string, limit: number) =>
      (await this.json(route + suffix, token, signal, limit)).value;
    return { repository: repository as string, commit: sha, directory: root, read };
  }

  /** Source review reads only pinned metadata and the relevant npm manifests. */
  async previewPythonSource(repository: unknown, commit: unknown, directory: unknown) {
    return reviewPinnedPythonSource(this.pinnedSourceReader(repository, commit, directory));
  }

  /** Host-only import; never send raw project files or account credentials to the browser. */
  async readPythonSource(repository: unknown, commit: unknown, directory: unknown) {
    return readPinnedPythonSource(this.pinnedSourceReader(repository, commit, directory));
  }

  async withPythonSourceArtifact<T>(
    repository: unknown,
    commit: unknown,
    directory: unknown,
    consume: (source: VerifiedPythonSourceArtifact) => T | Promise<T>,
  ) {
    const reader = this.pinnedSourceReader(repository, commit, directory);
    return withSourceArtifactScratch('python', (stagingRoot) =>
      withPinnedPythonArtifact(reader, stagingRoot, consume),
    );
  }

  async previewStaticSource(repository: unknown, commit: unknown, directory: unknown) {
    const { read, ...selection } = this.pinnedSourceReader(repository, commit, directory, 25000);
    return reviewPinnedStaticSource(selection, read);
  }

  async readStaticSource(repository: unknown, commit: unknown, directory: unknown, digest: string) {
    const { read, ...selection } = this.pinnedSourceReader(repository, commit, directory, 55000);
    return readPinnedStaticSource(selection, digest, read);
  }

  async withStaticSourceArtifact<T>(
    repository: unknown,
    commit: unknown,
    directory: unknown,
    digest: string,
    consume: (source: VerifiedStaticSourceArtifact) => T | Promise<T>,
  ) {
    const { read, ...selection } = this.pinnedSourceReader(repository, commit, directory, 55000);
    return withSourceArtifactScratch('static', (stagingRoot) =>
      withPinnedStaticArtifact(selection, digest, read, stagingRoot, consume),
    );
  }

  async analyze(repository: unknown, commit: unknown, directory: unknown) {
    const { token } = this.credential();
    const listing = await this.directory(repository, commit, directory);
    let manifest: unknown = null;
    if (listing.markers.includes('package.json')) {
      const file = listing.directory ? listing.directory + '/package.json' : 'package.json';
      const route = repositoryPath(repository);
      const encodedPath = file.split('/').map(encodeURIComponent).join('/');
      const { value } = await this.json(
        route + '/contents/' + encodedPath + '?ref=' + listing.commit,
        token,
        AbortSignal.timeout(20000),
      );
      const item = record(value);
      if (
        item.type !== 'file' ||
        item.path !== file ||
        item.encoding !== 'base64' ||
        typeof item.content !== 'string' ||
        !Number.isSafeInteger(item.size) ||
        (item.size as number) < 1 ||
        (item.size as number) > 65536
      )
        throw Error('invalid-project-manifest');
      const encoded = item.content.replace(/\s+/g, '');
      const bytes = Buffer.from(encoded, 'base64');
      if (bytes.length !== item.size || bytes.toString('base64') !== encoded)
        throw Error('invalid-project-manifest');
      manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown;
    }
    return { ...listing, analysis: analyzeProjectManifest(listing.markers, manifest) };
  }

  async directory(repository: unknown, commit: unknown, directory: unknown) {
    const { token } = this.credential();
    const root = directoryValue(directory);
    const sha = commitValue(commit);
    const route = repositoryPath(repository);
    const suffix = root ? '/' + root.split('/').map(encodeURIComponent).join('/') : '';
    const { value } = await this.json(
      route + '/contents' + suffix + '?ref=' + sha,
      token,
      AbortSignal.timeout(20000),
    );
    if (!Array.isArray(value) || value.length > 1000) throw Error('invalid-github-directory');
    const directories: string[] = [];
    const markers: string[] = [];
    for (const raw of value) {
      const item = record(raw);
      if (typeof item.name !== 'string' || item.name.includes('/') || !item.name)
        throw Error('invalid-github-directory-entry');
      const child = directoryValue(root ? root + '/' + item.name : item.name);
      if (item.path !== child) throw Error('invalid-github-directory-entry');
      if (item.type === 'dir') directories.push(child);
      if (
        item.type === 'file' &&
        (MARKERS.has(item.name) || parseNodeDirectEntrypoint('node ' + item.name) === item.name)
      )
        markers.push(item.name);
    }
    return {
      commit: sha,
      directory: root,
      directories: directories.sort(),
      markers: markers.sort(),
    };
  }
}

export const githubAccount = new GitHubAccountHost();
