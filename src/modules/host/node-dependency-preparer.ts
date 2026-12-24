import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { NodeProjectHost } from './node-project-host.ts';
import {
  SAFE_NPM_CI_COMMAND,
  SAFE_NPM_BUILD_CI_COMMAND,
  planNodeDependencies,
  parseNodeDirectEntrypoint,
} from '../../shared/node-dependency-plan.ts';

const PREFIX = '/data/data/com.termux/files/usr';
const RELEASE = /^r-[a-f0-9]{32}$/;
const LOCK_NAME = '.node-ports.lock';
const PROOF_NAME = '.pockethost-node-packages.json';
const ARGS: readonly string[] = SAFE_NPM_CI_COMMAND.slice(1);
const BUILD_ARGS: readonly string[] = SAFE_NPM_BUILD_CI_COMMAND.slice(1);
const MAX_PACKAGES_BYTES = 96 * 1024 * 1024;
const MAX_PACKAGES_ENTRIES = 16000;
const MAX_LOCK_BYTES = 140000;
const REQUIREMENT_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies'] as const;
const LOCK_ARGS = [
  'install',
  '--package-lock-only',
  '--lockfile-version=3',
  '--ignore-scripts',
  '--no-bin-links',
  '--no-audit',
  '--no-fund',
  '--workspaces=false',
  '--registry=https://registry.npmjs.org',
] as const;

function object(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new RangeError('Invalid Node requirements input');
  return input as Record<string, unknown>;
}

/** Only ordinary npm registry requirements are resolved. Never copy project scripts,
 * npm configuration or unreviewed resolution mechanisms into the npm workspace. */
function resolutionManifest(input: unknown): Record<string, unknown> {
  const pkg = object(input);
  if (
    [
      'workspaces',
      'overrides',
      'peerDependencies',
      'peerDependenciesMeta',
      'bundleDependencies',
      'bundledDependencies',
    ].some((key) => Object.hasOwn(pkg, key))
  )
    throw new RangeError('Unsupported npm resolution fields; review the manifest explicitly');
  if (typeof pkg.name !== 'string' || !/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/.test(pkg.name))
    throw new RangeError('Invalid npm package name');
  const scripts = object(pkg.scripts);
  if (parseNodeDirectEntrypoint(scripts.start) !== 'server.mjs')
    throw new RangeError('Node starter must use node server.mjs');
  const root: Record<string, unknown> = { name: pkg.name, version: pkg.version };
  for (const field of REQUIREMENT_FIELDS) {
    if (pkg[field] === undefined) continue;
    const entries = object(pkg[field]);
    for (const [name, range] of Object.entries(entries)) {
      if (
        !/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/.test(name) ||
        typeof range !== 'string' ||
        !/^[a-zA-Z0-9.*+~^<>=| -]{1,256}$/.test(range) ||
        !range.trim()
      )
        throw new RangeError('Only npm registry version requirements are supported');
    }
    if (Object.keys(entries).length) root[field] = entries;
  }
  // Reuse the canonical manifest/toolchain validation before contacting npm.
  const preview = {
    name: pkg.name,
    version: pkg.version,
    lockfileVersion: 3,
    packages: { '': root },
  };
  const plan = planNodeDependencies(pkg, preview);
  if (plan.dependencyCount > 500) throw new RangeError('Dependency budget exceeded');
  return root;
}

type RunNpm = (directory: string, args: readonly string[]) => Promise<void>;

// A child or inherited pipe did not close within the termination grace period.
// Keep the existing mutation lock and private scratch for manual reconciliation.
class NpmCompletionUnknown extends Error {}

/** Fixed binary, bounded time and output, no inherited admin environment or shell. */
async function runNpm(
  directory: string,
  args: readonly string[],
  termuxFrontend = false,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(PREFIX + '/bin/npm', [...args], {
      cwd: directory,
      detached: true,
      shell: false,
      env: {
        PATH: PREFIX + '/bin',
        HOME: directory,
        TMPDIR: PREFIX + '/tmp',
        ...(termuxFrontend
          ? {
              PREFIX,
              LD_LIBRARY_PATH: PREFIX + '/lib',
              npm_config_script_shell: PREFIX + '/bin/sh',
            }
          : {}),
        npm_config_cache: path.join(directory, '.npm-cache'),
        npm_config_ignore_scripts: 'true',
        npm_config_audit: 'false',
        npm_config_fund: 'false',
        npm_config_update_notifier: 'false',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = 0;
    let failed = false;
    let closeDeadline: ReturnType<typeof setTimeout> | undefined;
    const terminate = () => {
      if (failed) return;
      failed = true;
      clearTimeout(timeout);
      closeDeadline = setTimeout(() => {
        reject(
          new NpmCompletionUnknown('npm termination unverified; manual reconciliation required'),
        );
        // Release only our pipe handles, never signal an exited leader or an
        // unidentified descendant. A late close cannot authorize cleanup.
        child.stdout?.destroy();
        child.stderr?.destroy();
      }, 5_000);
      // Only signal the freshly spawned, separate group while its leader
      // is still tracked as alive. Never discover or adopt an orphan group.
      if (child.exitCode !== null || child.signalCode !== null) return;
      if (child.pid && child.pid > 1) {
        try {
          process.kill(-child.pid, 'SIGKILL');
          return;
        } catch {
          // Fall back to the owned child if group signalling is unavailable.
        }
      }
      try {
        child.kill('SIGKILL');
      } catch {
        // The close deadline still bounds the operation if signalling fails.
      }
    };
    const timeout = setTimeout(terminate, 120_000);
    const observe = (chunk: Buffer) => {
      output += chunk.byteLength;
      if (output > 128 * 1024) terminate();
    };
    child.stdout?.on('data', observe);
    child.stderr?.on('data', observe);
    child.once('error', (error) => {
      if (failed) return; // Wait for close or the existing termination deadline.
      clearTimeout(timeout);
      reject(new Error('Bounded npm dependency preparation unavailable', { cause: error }));
    });
    child.once('close', (status) => {
      clearTimeout(timeout);
      clearTimeout(closeDeadline);
      if (failed || status !== 0) reject(new Error('Bounded npm dependency preparation failed'));
      else resolve();
    });
  });
}

/** Reuse bounded npm ci with build tools for a reviewed frontend. */
export function runReviewedFrontendInstall(workspace: string): Promise<void> {
  return runNpm(workspace, BUILD_ARGS, true);
}

function privateDirectory(folder: string): void {
  const stat = lstatSync(folder);
  if (
    !path.isAbsolute(folder) ||
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    realpathSync(folder) !== folder ||
    stat.uid !== process.getuid?.() ||
    (stat.mode & 0o077) !== 0
  )
    throw new Error('Untrusted private Node dependency directory');
}

function checksum(source: string): string {
  return createHash('sha256').update(source).digest('hex');
}

/** Walk only the private npm output, disallow links/devices and cap disk usage.
 * Hash regular file bytes to detect changes when this release is later admitted.
 */
function attestPackageTree(root: string): { treeDigest: string; entries: number; bytes: number } {
  // npm creates node_modules with ordinary 0755 mode. Its 0700 parent
  // provides the private boundary, but ownership and symlinks still matter.
  const stat = lstatSync(root);
  if (
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    stat.uid !== process.getuid?.() ||
    realpathSync(root) !== root
  )
    throw new Error('Untrusted Node dependency directory');
  const hash = createHash('sha256');
  const pending = [root];
  const chunk = Buffer.allocUnsafe(64 * 1024);
  let entries = 0;
  let bytes = 0;
  while (pending.length) {
    const folder = pending.pop()!;
    const names = readdirSync(folder).sort();
    for (const name of names) {
      // The proof travels inside the published directory; exclude only this
      // exact root-level metadata file from the content hash.
      if (folder === root && name === PROOF_NAME) continue;
      const file = path.join(folder, name);
      const relative = path.relative(root, file);
      const stat = lstatSync(file);
      entries++;
      if (
        entries > MAX_PACKAGES_ENTRIES ||
        stat.uid !== process.getuid?.() ||
        stat.isSymbolicLink() ||
        (!stat.isFile() && !stat.isDirectory())
      )
        throw new Error('Unsafe npm dependency tree');
      if (stat.isDirectory()) {
        hash.update('D\0' + relative + '\0');
        pending.push(file);
        continue;
      }
      if (stat.nlink !== 1 || stat.size < 0 || !Number.isSafeInteger(stat.size))
        throw new Error('Unsafe npm dependency file');
      bytes += stat.size;
      if (bytes > MAX_PACKAGES_BYTES) throw new RangeError('Node dependencies exceed 96 MiB');
      const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const current = fstatSync(fd);
        if (
          current.ino !== stat.ino ||
          current.dev !== stat.dev ||
          current.size !== stat.size ||
          !current.isFile() ||
          current.nlink !== 1
        )
          throw new Error('npm dependency file changed during verification');
        hash.update('F\0' + relative + '\0' + stat.size + '\0');
        let remaining = stat.size;
        while (remaining > 0) {
          const amount = readSync(fd, chunk, 0, Math.min(chunk.length, remaining), null);
          if (amount <= 0) throw new Error('Incomplete npm dependency file');
          hash.update(chunk.subarray(0, amount));
          remaining -= amount;
        }
        const after = fstatSync(fd);
        if (after.size !== current.size || after.mtimeMs !== current.mtimeMs)
          throw new Error('npm dependency file changed during verification');
      } finally {
        closeSync(fd);
      }
    }
  }
  return { treeDigest: hash.digest('hex'), entries, bytes };
}

/** Verify that the disposable build copy contains exactly the attested
 * package bytes. Unlike npm's copy operation, this rejects hard links,
 * symbolic links, devices, extra entries and any changed content.
 */
export function verifyCopiedNodePackages(original: string, copy: string): void {
  const published = attestPackageTree(original);
  const staged = attestPackageTree(copy);
  if (
    staged.treeDigest !== published.treeDigest ||
    staged.entries !== published.entries ||
    staged.bytes !== published.bytes
  )
    throw new Error('Temporary Node package copy differs from verified release');
}

/**
 * Isolated npm preparation for explicitly approved owned releases.
 * Never called by the QA checkout or by service discovery.
 */
export class NodeDependencyPreparer {
  private readonly projects: NodeProjectHost;
  private readonly projectRoot: string;
  private readonly releaseInUse: (projectId: string, releaseId: string) => boolean;
  private readonly execute: RunNpm;
  constructor(
    projects: NodeProjectHost,
    projectRoot: string,
    releaseInUse: (projectId: string, releaseId: string) => boolean,
    execute: RunNpm = runNpm,
  ) {
    this.projects = projects;
    this.projectRoot = projectRoot;
    this.releaseInUse = releaseInUse;
    this.execute = execute;
  }

  /** Resolve a fresh npm lock in private scratch space; do not stage or install packages. */
  async resolveLock(projectId: string, input: unknown) {
    const body = object(input);
    if (Object.keys(body).sort().join(',') !== 'expectedCandidate,expectedRevision,packageJson')
      throw new RangeError('Invalid Node lock resolution request');
    const pkg = object(body.packageJson);
    if (Buffer.byteLength(JSON.stringify(pkg)) > MAX_LOCK_BYTES)
      throw new RangeError('Node manifest exceeds limit');
    const npmManifest = resolutionManifest(pkg);
    const assertCandidate = () => {
      const current = this.projects.inspect(projectId);
      if (
        current.candidateRelease !== body.expectedCandidate ||
        current.deploymentCount !== body.expectedRevision
      )
        throw new Error('Node candidate changed before lock resolution');
      return current;
    };
    assertCandidate();
    privateDirectory(this.projectRoot);
    const projectFolder = path.join(this.projectRoot, projectId);
    privateDirectory(projectFolder);
    const globalLock = path.join(this.projectRoot, LOCK_NAME);
    const lock = openSync(globalLock, 'wx', 0o600);
    closeSync(lock);
    let workspace: string | null = null;
    let completionUnknown = false;
    try {
      assertCandidate();
      const directory = path.join(projectFolder, '.node-lock-' + randomUUID());
      mkdirSync(directory, { mode: 0o700 });
      workspace = directory;
      const manifestFile = path.join(directory, 'package.json');
      const manifestText = JSON.stringify(npmManifest);
      writeFileSync(manifestFile, manifestText, { flag: 'wx', mode: 0o600 });
      await this.execute(directory, LOCK_ARGS);
      if (
        existsSync(path.join(directory, 'node_modules')) ||
        readFileSync(manifestFile, 'utf8') !== manifestText
      )
        throw new Error('npm lock resolution changed unexpected files');
      const lockFile = path.join(directory, 'package-lock.json');
      const stat = lstatSync(lockFile);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_LOCK_BYTES)
        throw new RangeError('Invalid or oversized npm lockfile');
      const packageLock: unknown = JSON.parse(readFileSync(lockFile, 'utf8'));
      const plan = planNodeDependencies(pkg, packageLock);
      if (plan.lockReview.missingDirectEntries.length || plan.lockReview.unreviewedSources.length)
        throw new Error('Resolved lock includes missing or unsupported package sources');
      const current = assertCandidate();
      return {
        packageLock,
        candidateRelease: current.candidateRelease,
        revision: current.deploymentCount,
      };
    } catch (error) {
      completionUnknown = error instanceof NpmCompletionUnknown;
      throw error;
    } finally {
      if (!completionUnknown) {
        if (workspace) rmSync(workspace, { recursive: true, force: true });
        rmSync(globalLock);
      }
    }
  }

  /** Read-only re-attestation: a proof file without matching package bytes is not success. */
  verifyPrepared(
    projectId: string,
    releaseId: string,
  ): { release: string; dependencyCount: number; verified: true } {
    if (!RELEASE.test(releaseId)) throw new RangeError('Invalid Node release for verification');
    const verified = this.projects.release(projectId, releaseId);
    const filename = path.join(verified.folder, 'node_modules', PROOF_NAME);
    const stat = lstatSync(filename);
    if (
      !stat.isFile() ||
      stat.isSymbolicLink() ||
      stat.nlink !== 1 ||
      stat.uid !== process.getuid?.() ||
      (stat.mode & 0o077) !== 0 ||
      stat.size > 2048
    )
      throw new Error('Untrusted Node dependency proof');
    const fd = openSync(filename, constants.O_RDONLY | constants.O_NOFOLLOW);
    let contents: string;
    try {
      const live = fstatSync(fd);
      if (live.ino !== stat.ino || live.dev !== stat.dev || live.size !== stat.size)
        throw new Error('Node dependency proof changed');
      contents = readFileSync(fd, 'utf8');
    } finally {
      closeSync(fd);
    }
    const proof: unknown = JSON.parse(contents);
    if (!proof || typeof proof !== 'object' || Array.isArray(proof))
      throw new Error('Invalid Node dependency proof');
    const value = proof as Record<string, unknown>;
    const expected = [
      'bytes',
      'dependencyCount',
      'entries',
      'lockDigest',
      'owner',
      'release',
      'schema',
      'treeDigest',
    ].join(',');
    if (
      Object.keys(value).sort().join(',') !== expected ||
      value.schema !== 1 ||
      value.owner !== 'pockethost-node-packages' ||
      value.release !== releaseId ||
      value.dependencyCount !== verified.plan.dependencyCount ||
      value.lockDigest !== checksum(verified.source.lock)
    )
      throw new Error('Node dependency proof does not match release');
    const tree = attestPackageTree(path.join(verified.folder, 'node_modules'));
    if (
      value.treeDigest !== tree.treeDigest ||
      value.entries !== tree.entries ||
      value.bytes !== tree.bytes
    )
      throw new Error('Node installed dependency tree digest mismatch');
    return { release: releaseId, dependencyCount: verified.plan.dependencyCount, verified: true };
  }

  async prepare(
    projectId: string,
    releaseId: string,
    approved: boolean,
  ): Promise<{ release: string; dependencyCount: number; prepared: true }> {
    if (approved !== true)
      throw new Error('Explicit owned dependency installation approval required');
    if (!RELEASE.test(releaseId))
      throw new RangeError('Invalid Node release for dependency preparation');
    const summary = this.projects.inspect(projectId);
    if (summary.candidateRelease !== releaseId)
      throw new Error('Node candidate changed before package preparation');
    const verified = this.projects.release(projectId, releaseId);
    const { plan } = verified;
    if (plan.dependencyCount === 0)
      throw new Error('Node candidate has no dependencies to prepare');
    const issues = [
      ...plan.lockReview.missingDirectEntries,
      ...plan.lockReview.unreviewedSources,
      ...plan.lockReview.installScripts,
    ];
    if (issues.length) throw new Error('Node dependency lockfile requires manual review');
    if (this.releaseInUse(projectId, releaseId) !== false)
      throw new Error('Active or unverified Node release cannot be prepared');
    privateDirectory(this.projectRoot);
    privateDirectory(verified.projectFolder);
    privateDirectory(verified.folder);

    const globalLock = path.join(this.projectRoot, LOCK_NAME);
    const lock = openSync(globalLock, 'wx', 0o600);
    closeSync(lock);
    let workspace: string | null = null;
    let completionUnknown = false;
    try {
      // Reverify under the same lock as deployment/stage/backup.
      if (
        this.projects.inspect(projectId).candidateRelease !== releaseId ||
        this.releaseInUse(projectId, releaseId) !== false
      )
        throw new Error('Node dependency candidate changed during admission');
      const current = this.projects.release(projectId, releaseId);
      if (existsSync(path.join(current.folder, 'node_modules')))
        throw new Error('Existing or ambiguous Node dependency installation refused');
      const directory = path.join(current.projectFolder, '.node-packages-' + randomUUID());
      mkdirSync(directory, { mode: 0o700 });
      workspace = directory;
      writeFileSync(path.join(workspace, 'package.json'), current.source.manifest, {
        flag: 'wx',
        mode: 0o600,
      });
      writeFileSync(path.join(workspace, 'package-lock.json'), current.source.lock, {
        flag: 'wx',
        mode: 0o600,
      });

      // Build-capable releases need devDependencies. This step still runs
      // npm ci with lifecycle scripts and binary links disabled; no build runs.
      await this.execute(workspace, plan.commands.build !== null ? BUILD_ARGS : ARGS);
      const modules = path.join(workspace, 'node_modules');
      const tree = attestPackageTree(modules);
      // No npm source or scripts may rewrite the verified input during preparation.
      if (
        readFileSync(path.join(workspace, 'package.json'), 'utf8') !== current.source.manifest ||
        readFileSync(path.join(workspace, 'package-lock.json'), 'utf8') !== current.source.lock
      )
        throw new Error('Node package input changed during preparation');
      if (
        this.projects.inspect(projectId).candidateRelease !== releaseId ||
        this.releaseInUse(projectId, releaseId) !== false
      )
        throw new Error('Node candidate changed during package preparation');
      this.projects.release(projectId, releaseId);
      // Write the attestation *inside* staged node_modules before a single
      // atomic directory rename. Power loss cannot publish unproven modules.
      writeFileSync(
        path.join(modules, PROOF_NAME),
        JSON.stringify({
          schema: 1,
          owner: 'pockethost-node-packages',
          release: releaseId,
          lockDigest: checksum(current.source.lock),
          dependencyCount: plan.dependencyCount,
          treeDigest: tree.treeDigest,
          entries: tree.entries,
          bytes: tree.bytes,
        }) + '\n',
        { flag: 'wx', mode: 0o600 },
      );
      const published = path.join(current.folder, 'node_modules');
      renameSync(modules, published);
      try {
        // A successful npm exit is not proof: re-open the *published* tree
        // and verify its attestation before acknowledging the operation.
        this.verifyPrepared(projectId, releaseId);
      } catch (error) {
        // Only the directory freshly created under our exclusive lock may be
        // removed here. No prior release or foreign service is affected.
        rmSync(published, { recursive: true, force: true });
        throw error;
      }
      return { release: releaseId, dependencyCount: plan.dependencyCount, prepared: true };
    } catch (error) {
      completionUnknown = error instanceof NpmCompletionUnknown;
      throw error;
    } finally {
      if (!completionUnknown) {
        if (workspace) rmSync(workspace, { recursive: true, force: true });
        rmSync(globalLock);
      }
    }
  }
}
