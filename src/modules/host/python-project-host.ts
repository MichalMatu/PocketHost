import { HOSTING_INSTALLED_LIMIT } from '../../shared/hosting-capacity.ts';
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { readAttestedSourceFile, type AttestedSourceFile } from './hosting-source-artifact.ts';
import type { VerifiedPythonSourceArtifact } from './python-github-source.ts';
import path from 'node:path';
import os from 'node:os';
import {
  reviewPythonRuntimeSelection,
  reviewPythonHttpSelection,
} from '../../shared/python-runtime-selection.ts';
import { reviewPythonDataSelection } from '../../shared/python-data-selection.ts';
import { absent, atomic, checkedDirectory, privateText } from './node-runit-storage.ts';
import { outputProof } from './node-build-preparer.ts';
import { inspectHostingCatalog } from './hosting-catalog-inventory.ts';
import { requireHostingStageHeadroom } from './hosting-staging-headroom.ts';
import { preparePythonReleaseVenv } from './python-release-preparer.ts';
import { preparePythonFrontend } from './python-frontend-preparer.ts';
import { acquireStandaloneLifecycleLock } from './termux-file-attestation.ts';
import {
  resolvePythonReleaseLaunch,
  type PythonReleaseLaunchSpec,
} from './python-release-launcher.ts';

const PROJECT = /^python-[a-f0-9]{32}$/;
const RELEASE = /^r-[a-f0-9]{32}$/;
const SHA = /^[a-f0-9]{40}$/;
const HASH = /^[a-f0-9]{64}$/;
const PROJECT_FILE = '.pockethost-python.json';
const SOURCE_FILE = '.pockethost-python-source.json';
const MAX_FILES = 2048;
const MAX_BYTES = 64 * 1024 * 1024;
const MAX_FILE = 8 * 1024 * 1024;

type Frontend = {
  reviewedBuildScript: string;
  reviewedCommands: Record<string, string>;
};

type SourceInput = {
  repository: string;
  commit: string;
  directory: string;
  runtime: unknown;
  http: unknown;
  data: unknown;
  frontend: Frontend | null;
  environment: Record<string, string>;
} & (
  | { files: Readonly<Record<string, Buffer>> }
  | Pick<VerifiedPythonSourceArtifact, 'artifact' | 'entries'>
);
type PythonStageFile = Buffer | { root: string; entry: AttestedSourceFile };

function sourceFiles(input: SourceInput): Map<string, PythonStageFile> {
  const files = new Map<string, PythonStageFile>();
  if ('artifact' in input) {
    if ('files' in input) throw new Error('Ambiguous Python source input');
    const { artifact, entries } = input;
    if (artifact.files.length !== entries.length || entries.length > MAX_FILES)
      throw new Error('Python artifact inventory mismatch');
    const available = new Map(artifact.files.map((entry) => [entry.relative, entry]));
    if (available.size !== entries.length) throw new Error('Python artifact inventory mismatch');
    let bytes = 0;
    for (const { name, relative } of entries) {
      const entry = available.get(relative);
      if (!entry || files.has(name)) throw new Error('Python artifact inventory mismatch');
      available.delete(relative);
      bytes += entry.bytes;
      files.set(name, { root: artifact.directory, entry });
    }
    if (bytes !== artifact.bytes) throw new Error('Python artifact byte total mismatch');
  } else {
    for (const [name, bytes] of Object.entries(input.files)) {
      if (!Buffer.isBuffer(bytes)) throw new Error('Unsupported Python source file');
      files.set(name, bytes);
    }
  }
  return files;
}

type Project = {
  schema: 1;
  id: string;
  name: string;
  createdAt: string;
  candidateRelease: string | null;
};

type ReleaseProof = {
  schema: 1;
  id: string;
  repository: string;
  commit: string;
  directory: string;
  files: Record<string, string>;
  runtime: ReturnType<typeof reviewPythonRuntimeSelection>;
  http: ReturnType<typeof reviewPythonHttpSelection>;
  data: ReturnType<typeof reviewPythonDataSelection>;
  frontend: Frontend | null;
  environmentDigest: string;
};

function digest(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

function privateDirectory(folder: string): void {
  checkedDirectory(folder);
  if ((lstatSync(folder).mode & 0o077) !== 0) throw new Error('Expected private Python directory');
}

export function validPythonSourcePath(name: string): boolean {
  return (
    name.length <= 512 &&
    name
      .split('/')
      .every(
        (part) =>
          /^[A-Za-z0-9._-]{1,160}$/.test(part) &&
          !['.', '..', '.git', 'node_modules', '__pycache__', '.venv', '.admin_password'].includes(
            part,
          ) &&
          (!part.startsWith('.env') || part === '.env.example'),
      ) &&
    !/\.(?:sqlite3?|db|pyc)$/i.test(name)
  );
}

function nameOf(name: unknown): string {
  if (typeof name !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N} ._-]{1,59}$/u.test(name.trim()))
    throw new RangeError('Invalid Python project name');
  return name.trim();
}

function checkFrontend(
  files: readonly string[],
  runtime: ReleaseProof['runtime'],
  frontend: Frontend | null,
): Frontend | null {
  const dir = runtime.source.frontendDirectory;
  if (dir === null && frontend === null) return null;
  if (
    dir === null ||
    !frontend ||
    typeof frontend.reviewedBuildScript !== 'string' ||
    !frontend.reviewedBuildScript.trim() ||
    frontend.reviewedBuildScript.length > 4096 ||
    !frontend.reviewedCommands ||
    typeof frontend.reviewedCommands !== 'object' ||
    Array.isArray(frontend.reviewedCommands) ||
    Object.entries(frontend.reviewedCommands).length > 32 ||
    Object.entries(frontend.reviewedCommands).some(
      ([cmd, pkg]) =>
        !/^[A-Za-z0-9._-]{1,80}$/.test(cmd) ||
        typeof pkg !== 'string' ||
        !/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/.test(pkg),
    )
  )
    throw new Error('Expected reviewed frontend build and command selection');
  const prefix = dir === '.' ? '' : dir + '/';
  if (files.some((file) => file.startsWith(prefix + 'dist/')))
    throw new Error('Frontend source cannot contain generated dist');
  return structuredClone(frontend);
}

function environmentText(value: Record<string, string>): string {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length > 64 ||
    Object.entries(value).some(
      ([key, val]) =>
        !/^[A-Z][A-Z0-9_]{0,63}$/.test(key) ||
        typeof val !== 'string' ||
        val.length > 4096 ||
        val.includes('\0'),
    )
  )
    throw new Error('Invalid Python application settings');
  const raw = JSON.stringify(value) + '\n';
  if (Buffer.byteLength(raw) > 65536) throw new Error('Python application settings too large');
  return raw;
}

/** Owned source and preparation store. GitHub transport and lifecycle are
 * separate: a trusted importer proves the pinned commit before staging bytes.
 */
export class PythonProjectHost {
  private readonly root: string;
  private readonly retainedId: string | undefined;

  constructor(root = path.join(os.homedir(), 'PocketHost-PythonProjects'), retainedId?: string) {
    this.root = root;
    this.retainedId = retainedId;
  }

  private folder(id: string): string {
    if (!PROJECT.test(id)) throw new RangeError('Invalid Python project ID');
    if (this.retainedId !== undefined && this.retainedId !== id)
      throw new Error('Retained Python identity mismatch');
    const folder =
      this.retainedId === undefined
        ? path.join(this.root, id)
        : path.join(this.root, '.retired', id, 'project');
    for (const dir of [this.root, folder, path.join(folder, 'releases'), path.join(folder, 'data')])
      privateDirectory(dir);
    return folder;
  }

  private project(id: string): Project {
    const folder = this.folder(id);
    const record = JSON.parse(privateText(path.join(folder, PROJECT_FILE))) as Project;
    if (
      record.schema !== 1 ||
      record.id !== id ||
      nameOf(record.name) !== record.name ||
      !Number.isFinite(Date.parse(record.createdAt)) ||
      (record.candidateRelease !== null && !RELEASE.test(record.candidateRelease))
    )
      throw new Error('Unverified Python project');
    if (record.candidateRelease)
      privateDirectory(path.join(folder, 'releases', record.candidateRelease));
    return record;
  }

  inspect(id: string) {
    return { ...this.project(id), kind: 'python' as const };
  }

  private ids(): string[] {
    if (this.retainedId !== undefined) throw new Error('Retained Python view is read-only');
    if (absent(this.root)) return [];
    privateDirectory(this.root);
    const ids = readdirSync(this.root)
      .filter((id) => PROJECT.test(id))
      .sort();
    if (ids.length > HOSTING_INSTALLED_LIMIT) throw new Error('Python project limit exceeded');
    return ids;
  }

  list() {
    return this.ids().map((id) => this.inspect(id));
  }
  catalogInventory() {
    return inspectHostingCatalog(this.ids(), (id) => this.inspect(id));
  }

  create(name: unknown) {
    if (this.retainedId !== undefined) throw new Error('Retained Python view is read-only');
    const title = nameOf(name);
    if (absent(this.root)) mkdirSync(this.root, { mode: 0o700 });
    privateDirectory(this.root);
    const unlock = acquireStandaloneLifecycleLock(path.join(this.root, PROJECT_FILE));
    try {
      if (this.ids().length >= HOSTING_INSTALLED_LIMIT)
        throw new Error('Python project limit reached');
      const id = 'python-' + randomUUID().replaceAll('-', '');
      const folder = path.join(this.root, id);
      mkdirSync(folder, { mode: 0o700 });
      mkdirSync(path.join(folder, 'releases'), { mode: 0o700 });
      mkdirSync(path.join(folder, 'data'), { mode: 0o700 });
      const project: Project = {
        schema: 1,
        id,
        name: title,
        createdAt: new Date().toISOString(),
        candidateRelease: null,
      };
      atomic(folder, PROJECT_FILE, JSON.stringify(project) + '\n');
      return this.inspect(id);
    } finally {
      unlock();
    }
  }

  private lockProject(folder: string): () => void {
    if (this.retainedId !== undefined) throw new Error('Retained Python view is read-only');
    const rootUnlock = acquireStandaloneLifecycleLock(path.join(this.root, PROJECT_FILE));
    try {
      privateDirectory(folder);
      if (!absent(path.join(this.root, '.retired', path.basename(folder))))
        throw new Error('Python archive requires reconciliation');
      const projectUnlock = acquireStandaloneLifecycleLock(path.join(folder, PROJECT_FILE));
      return () => {
        try {
          projectUnlock();
        } finally {
          rootUnlock();
        }
      };
    } catch (error) {
      rootUnlock();
      throw error;
    }
  }

  stage(id: string, expectedCandidate: string | null, input: SourceInput) {
    const folder = this.folder(id);
    const unlock = this.lockProject(folder);
    try {
      const project = this.project(id);
      if (project.candidateRelease !== expectedCandidate)
        throw new Error('Python candidate changed');
      if (
        !/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(input.repository) ||
        !SHA.test(input.commit) ||
        (input.directory !== '' && !validPythonSourcePath(input.directory))
      )
        throw new Error('Expected pinned repository source identity');
      const files = sourceFiles(input);
      const names = [...files.keys()].sort();
      if (names.length === 0 || names.length > MAX_FILES)
        throw new Error('Python source file budget exceeded');
      let bytes = 0;
      const hashes: Record<string, string> = Object.create(null);
      const dirs = new Set<string>();
      for (const name of names) {
        const content = files.get(name)!;
        const length = Buffer.isBuffer(content) ? content.length : content.entry.bytes;
        const sha = Buffer.isBuffer(content) ? digest(content) : content.entry.sha256;
        if (
          !validPythonSourcePath(name) ||
          !Number.isSafeInteger(length) ||
          length < 0 ||
          length > MAX_FILE ||
          !HASH.test(sha)
        )
          throw new Error('Unsupported Python source file');
        bytes += length;
        if (bytes > MAX_BYTES) throw new Error('Python source size budget exceeded');
        hashes[name] = sha;
        const parts = name.split('/');
        for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
      }
      if (names.some((name) => dirs.has(name))) throw new Error('Python source path collision');
      const runtime = reviewPythonRuntimeSelection(names, input.runtime);
      const http = reviewPythonHttpSelection(input.http);
      const data = reviewPythonDataSelection(names, runtime.profile, http, input.data);
      const frontend = checkFrontend(names, runtime, input.frontend);
      const env = environmentText(input.environment);
      const releases = path.join(folder, 'releases');
      if (readdirSync(releases).length >= 12) throw new Error('Python release limit reached');
      requireHostingStageHeadroom(releases, bytes, 'Python source staging');
      const release = 'r-' + randomUUID().replaceAll('-', '');
      const root = path.join(releases, release);
      const source = path.join(root, 'source');
      mkdirSync(root, { mode: 0o700 });
      const created = lstatSync(root);
      try {
        privateDirectory(root);
        mkdirSync(source, { mode: 0o700 });
        for (const dir of [...dirs].sort()) mkdirSync(path.join(source, dir), { mode: 0o700 });
        for (const name of names) {
          const content = files.get(name)!;
          const destination = path.join(source, name);
          if (Buffer.isBuffer(content)) {
            writeFileSync(destination, content, { mode: 0o600, flag: 'wx' });
          } else {
            const fd = openSync(
              destination,
              constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
              0o600,
            );
            try {
              readAttestedSourceFile(content.root, content.entry, (chunk) =>
                writeFileSync(fd, chunk),
              );
              if (fstatSync(fd).size !== content.entry.bytes)
                throw new Error('Incomplete Python artifact copy');
            } finally {
              closeSync(fd);
            }
          }
        }
        const proof: ReleaseProof = {
          schema: 1,
          id: release,
          repository: input.repository,
          commit: input.commit,
          directory: input.directory,
          files: hashes,
          runtime,
          http,
          data,
          frontend,
          environmentDigest: digest(env),
        };
        writeFileSync(path.join(root, SOURCE_FILE), JSON.stringify(proof) + '\n', {
          mode: 0o600,
          flag: 'wx',
        });
        writeFileSync(path.join(root, 'environment.json'), env, { mode: 0o600, flag: 'wx' });
        this.verified(id, release);
      } catch (error) {
        // Only this newly created release, before the catalog pointer write was attempted.
        try {
          privateDirectory(root);
          const current = lstatSync(root);
          if (
            current.dev !== created.dev ||
            current.ino !== created.ino ||
            current.uid !== created.uid
          )
            throw new Error('Python release ownership changed; cleanup refused');
          rmSync(root, { recursive: true, force: false });
        } catch (cleanupError) {
          throw new AggregateError(
            [error, cleanupError],
            'Python release failed and owned cleanup was refused',
          );
        }
        throw error;
      }
      project.candidateRelease = release;
      atomic(folder, PROJECT_FILE, JSON.stringify(project) + '\n');
      return this.inspect(id);
    } finally {
      unlock();
    }
  }

  private verified(id: string, release: string) {
    const folder = this.folder(id);
    if (!RELEASE.test(release)) throw new Error('Invalid Python release ID');
    const root = path.join(folder, 'releases', release);
    const source = path.join(root, 'source');
    privateDirectory(root);
    privateDirectory(source);
    const proof = JSON.parse(
      privateText(path.join(root, SOURCE_FILE), 2 * 1024 * 1024),
    ) as ReleaseProof;
    const names = Object.keys(proof.files).sort();
    if (
      proof.schema !== 1 ||
      proof.id !== release ||
      !SHA.test(proof.commit) ||
      !/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(proof.repository) ||
      typeof proof.directory !== 'string' ||
      (proof.directory !== '' && !validPythonSourcePath(proof.directory)) ||
      names.length === 0 ||
      names.length > MAX_FILES ||
      names.some((name) => !validPythonSourcePath(name) || !HASH.test(proof.files[name]!))
    )
      throw new Error('Unverified Python source receipt');
    reviewPythonRuntimeSelection(names, proof.runtime);
    reviewPythonHttpSelection(proof.http);
    reviewPythonDataSelection(names, proof.runtime.profile, proof.http, proof.data);
    checkFrontend(names, proof.runtime, proof.frontend);
    if (digest(privateText(path.join(root, 'environment.json'), 65536)) !== proof.environmentDigest)
      throw new Error('Python release settings changed');
    const expected = new Set(names);
    const allowedDirs = new Set<string>();
    for (const name of names) {
      const parts = name.split('/');
      for (let i = 1; i < parts.length; i++) allowedDirs.add(parts.slice(0, i).join('/'));
    }
    const artifact = proof.runtime.source.frontendDirectory;
    const dist = artifact === null ? null : artifact === '.' ? 'dist' : artifact + '/dist';
    const frontendReceipt = path.join(root, '.python-frontend-prepared.json');
    let frontendVerified = false;
    let bytes = 0;
    const walk = (dir: string, prefix: string): void => {
      privateDirectory(dir);
      for (const entry of readdirSync(dir)) {
        const name = prefix + entry;
        const file = path.join(dir, entry);
        if (name === dist && !absent(frontendReceipt)) {
          const receipt = JSON.parse(privateText(frontendReceipt));
          if (receipt.treeDigest !== outputProof(file).treeDigest)
            throw new Error('Python frontend artifact changed');
          frontendVerified = true;
          continue;
        }
        const stat = lstatSync(file);
        if (stat.isDirectory() && allowedDirs.has(name)) walk(file, name + '/');
        else {
          if (
            !expected.delete(name) ||
            !stat.isFile() ||
            stat.nlink !== 1 ||
            stat.uid !== process.getuid?.() ||
            stat.size > MAX_FILE
          )
            throw new Error('Unexpected Python source entry');
          bytes += stat.size;
          if (bytes > MAX_BYTES || digest(readFileSync(file)) !== proof.files[name])
            throw new Error('Python source changed');
        }
      }
    };
    walk(source, '');
    if (expected.size !== 0) throw new Error('Python source file missing');
    if (!absent(frontendReceipt) && !frontendVerified)
      throw new Error('Python frontend artifact missing');
    return { root, source, folder, proof };
  }

  async prepare(id: string, release: string, container: string, approved: boolean): Promise<void> {
    const folder = this.folder(id);
    const unlock = this.lockProject(folder);
    try {
      if (approved !== true || this.project(id).candidateRelease !== release)
        throw new Error('Python candidate preparation not approved or changed');
      const candidate = this.verified(id, release);
      const verifyCandidate = () => {
        this.verified(id, release);
      };
      await preparePythonReleaseVenv({
        releaseRoot: candidate.root,
        runtime: candidate.proof.runtime,
        container,
        verifyCandidate,
      });
      if (candidate.proof.frontend && candidate.proof.runtime.source.frontendDirectory !== null)
        await preparePythonFrontend({
          releaseRoot: candidate.root,
          frontendDirectory: candidate.proof.runtime.source.frontendDirectory,
          ...candidate.proof.frontend,
          verifyCandidate,
        });
      verifyCandidate();
    } finally {
      unlock();
    }
  }

  /** Inventory only; preparation and source integrity are verified on detail reads. */
  releaseIds(id: string): string[] {
    const folder = this.folder(id);
    this.project(id);
    const releases = path.join(folder, 'releases');
    const ids = readdirSync(releases).sort();
    if (ids.length > 12 || ids.some((release) => !RELEASE.test(release)))
      throw new Error('Unverified Python release inventory');
    for (const release of ids) privateDirectory(path.join(releases, release));
    return ids;
  }

  /** A failed venv-only preparation is inert once its foreground session has
   * been proved absent by the launcher. Keep the partial venv, not a new
   * preparation receipt. Frontend scratch, initialization and other unknown
   * layouts still require reconciliation. Caller serializes project changes. */
  assertArchivableDraftRelease(id: string, release: string, allowPartial = false): void {
    const { root } = this.verified(id, release);
    const entries = readdirSync(root).sort().join(',');
    const untouched = '.pockethost-python-source.json,environment.json,source';
    if (entries === untouched) return;
    if (allowPartial && entries === untouched + ',venv') {
      privateDirectory(path.join(root, 'venv'));
      return;
    }
    throw new Error('Python archive requires untouched source or settled venv preparation');
  }

  inspectRelease(id: string, release: string, container: string) {
    this.project(id);
    const candidate = this.verified(id, release);
    const { root, proof } = candidate;
    const names = Object.keys(proof.files).sort();
    const runtime = reviewPythonRuntimeSelection(names, proof.runtime);
    const http = reviewPythonHttpSelection(proof.http);
    const data = reviewPythonDataSelection(names, runtime.profile, http, proof.data);
    const untouched = [
      'venv',
      '.python-prepare-session.jsonl',
      '.python-venv-prepared.json',
      '.python-frontend-build',
      '.python-frontend-prepared.json',
    ].every((entry) => absent(path.join(root, entry)));
    let preparation: 'not-prepared' | 'prepared' | 'unknown' = 'unknown';
    if (untouched) preparation = 'not-prepared';
    else {
      try {
        this.preparedSpec(candidate, 19400, container);
        preparation = 'prepared';
      } catch {
        // Partial or changed preparation cannot be presented as ready.
      }
    }
    return {
      id: release,
      repository: proof.repository,
      commit: proof.commit,
      directory: proof.directory,
      files: names,
      source: runtime.source,
      profile: runtime.profile,
      guestPackages: runtime.guestPackages,
      initializationReviewed: runtime.initializationArgs !== null,
      http,
      data,
      preparation,
    };
  }

  /** Internal launch input, not an HTTP projection. Caller owns the reserved
   * port, qualified guest, persistent data mapping and initialization.
   */
  launchSpec(
    id: string,
    release: string,
    port: number,
    container: string,
  ): PythonReleaseLaunchSpec {
    return this.preparedSpec(this.verified(id, release), port, container);
  }

  private preparedSpec(
    candidate: ReturnType<PythonProjectHost['verified']>,
    port: number,
    container: string,
  ): PythonReleaseLaunchSpec {
    const { root, source, folder, proof } = candidate;
    const receipt = JSON.parse(privateText(path.join(root, '.python-venv-prepared.json')));
    const requirements = proof.runtime.source.requirementsFile;
    if (
      receipt.profile !== proof.runtime.profile ||
      receipt.requirementsSha256 !== (requirements === null ? null : proof.files[requirements]) ||
      !absent(path.join(root, '.python-prepare-session.jsonl')) ||
      (proof.frontend && absent(path.join(root, '.python-frontend-prepared.json')))
    )
      throw new Error('Python release preparation unverified');
    const venvRoot = path.join(root, 'venv');
    privateDirectory(venvRoot);
    const interpreter = lstatSync(path.join(venvRoot, 'bin/python'));
    if (!interpreter.isFile() || (interpreter.mode & 0o111) === 0)
      throw new Error('Python release interpreter unavailable');
    const spec: PythonReleaseLaunchSpec = {
      runtime: proof.runtime,
      http: proof.http,
      data: proof.data,
      sourceRoot: source,
      venvRoot,
      dataRoot: path.join(folder, 'data'),
      sourceEntries: readdirSync(source).sort(),
      port,
      phase: 'start',
      container,
      environmentFile: path.join(root, 'environment.json'),
    };
    resolvePythonReleaseLaunch(spec);
    return spec;
  }
}
