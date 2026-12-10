import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  cpSync,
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
import { NodeProjectHost, decodeNodeAsset } from './node-project-host.ts';
import { NodeDependencyPreparer, verifyCopiedNodePackages } from './node-dependency-preparer.ts';

const PREFIX = '/data/data/com.termux/files/usr';
const RELEASE = /^r-[a-f0-9]{32}$/;
const LOCK_NAME = '.node-ports.lock';
const PROOF = '.pockethost-node-build.json';
const MAX_BYTES = 16 * 1024 * 1024;
const MAX_ENTRIES = 512;
const MAX_BIN_TOOLS = 64;
const PACKAGE_BIN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;
type RunBuild = (workspace: string) => Promise<void>;

// Preserve private scratch and the mutation lock if termination cannot be verified.
class BuildCompletionUnknown extends Error {}

function digest(contents: string): string {
  return createHash('sha256').update(contents).digest('hex');
}
function privateDir(folder: string): void {
  const stat = lstatSync(folder);
  if (
    !path.isAbsolute(folder) ||
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    realpathSync(folder) !== folder ||
    stat.uid !== process.getuid?.() ||
    (stat.mode & 0o077) !== 0
  )
    throw new Error('Untrusted private Node build workspace');
}

/** Native, bounded npm invocation. The explicitly approved build script may
 * execute project code under the Termux UID; a private folder is NOT an OS sandbox.
 * Only trusted owner-reviewed code should be approved for this DEV operation.
 */
async function runBuild(workspace: string, termuxFrontend = false): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(PREFIX + '/bin/npm', ['run', 'build', '--ignore-scripts'], {
      cwd: workspace,
      detached: true,
      shell: false,
      env: {
        PATH: PREFIX + '/bin',
        HOME: workspace,
        TMPDIR: PREFIX + '/tmp',
        NODE_ENV: 'production',
        CI: 'true',
        ...(termuxFrontend
          ? {
              PREFIX,
              LD_LIBRARY_PATH: PREFIX + '/lib',
              npm_config_script_shell: PREFIX + '/bin/sh',
            }
          : {}),
        npm_config_cache: path.join(workspace, '.npm-cache'),
        npm_config_audit: 'false',
        npm_config_fund: 'false',
        npm_config_update_notifier: 'false',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = 0;
    let exceeded = false;
    let closeDeadline: ReturnType<typeof setTimeout> | undefined;
    const terminate = () => {
      if (exceeded) return;
      exceeded = true;
      clearTimeout(timeout);
      closeDeadline = setTimeout(() => {
        reject(
          new BuildCompletionUnknown(
            'Node build termination unverified; manual reconciliation required',
          ),
        );
        child.stdout?.destroy();
        child.stderr?.destroy();
      }, 5_000);
      // Never signal a group whose freshly spawned leader has already exited.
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
    const timeout = setTimeout(terminate, 90_000);
    const observe = (chunk: Buffer) => {
      output += chunk.byteLength;
      if (output > 96 * 1024) terminate();
    };
    child.stdout?.on('data', observe);
    child.stderr?.on('data', observe);
    child.once('error', (error) => {
      if (exceeded) return;
      if (child.pid) {
        terminate();
        return;
      }
      clearTimeout(timeout);
      reject(new Error('Owned Node build process unavailable', { cause: error }));
    });
    child.once('close', (status) => {
      clearTimeout(timeout);
      clearTimeout(closeDeadline);
      if (exceeded || status !== 0) reject(new Error('Bounded owned Node build failed'));
      else resolve();
    });
  });
}

export function outputProof(folder: string): {
  treeDigest: string;
  bytes: number;
  entries: number;
} {
  const root = lstatSync(folder);
  if (
    !root.isDirectory() ||
    root.isSymbolicLink() ||
    realpathSync(folder) !== folder ||
    root.uid !== process.getuid?.()
  )
    throw new Error('Unsafe Node build artifact directory');
  const hash = createHash('sha256');
  const pending = [folder];
  const chunk = Buffer.allocUnsafe(64 * 1024);
  let bytes = 0,
    entries = 0,
    files = 0;
  while (pending.length) {
    const parent = pending.pop()!;
    for (const name of readdirSync(parent).sort()) {
      if (parent === folder && name === PROOF) continue;
      const file = path.join(parent, name);
      const relative = path.relative(folder, file);
      const stat = lstatSync(file);
      entries++;
      if (
        entries > MAX_ENTRIES ||
        stat.uid !== process.getuid?.() ||
        stat.isSymbolicLink() ||
        (!stat.isDirectory() && !stat.isFile())
      )
        throw new Error('Unsafe Node build artifact entry');
      if (stat.isDirectory()) {
        hash.update('D\0' + relative + '\0');
        pending.push(file);
        continue;
      }
      if (stat.nlink !== 1 || stat.size < 0 || !Number.isSafeInteger(stat.size))
        throw new Error('Unsafe Node build artifact file');
      files++;
      bytes += stat.size;
      if (bytes > MAX_BYTES) throw new RangeError('Node build artifact exceeds 16 MiB');
      const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const live = fstatSync(fd);
        if (
          live.ino !== stat.ino ||
          live.dev !== stat.dev ||
          live.size !== stat.size ||
          !live.isFile() ||
          live.nlink !== 1
        )
          throw new Error('Node artifact changed during verification');
        hash.update('F\0' + relative + '\0' + stat.size + '\0');
        let left = stat.size;
        while (left > 0) {
          const n = readSync(fd, chunk, 0, Math.min(chunk.length, left), null);
          if (n <= 0) throw new Error('Incomplete Node artifact');
          hash.update(chunk.subarray(0, n));
          left -= n;
        }
        const after = fstatSync(fd);
        if (after.size !== live.size || after.mtimeMs !== live.mtimeMs)
          throw new Error('Node artifact changed during verification');
      } finally {
        closeSync(fd);
      }
    }
  }
  if (files === 0) throw new Error('Node build produced no regular files');
  return { treeDigest: hash.digest('hex'), bytes, entries };
}

/** Run the same bounded build for a reviewed frontend in private scratch. */
export function runReviewedFrontendBuild(workspace: string): Promise<void> {
  return runBuild(workspace, true);
}

function shellQuote(input: string): string {
  return "'" + input.replaceAll("'", "'\\''") + "'";
}

/**
 * npm ci --no-bin-links keeps the attested install free of symlinks. Rebuild
 * just the reviewed package executables as short shell shims inside a
 * *throwaway build copy*. Nothing is added to a published node_modules tree.
 */
export function stageNodeBuildBinaries(
  workspace: string,
  reviewedCommands?: Readonly<Record<string, string>>,
): number {
  privateDir(workspace);
  const selected =
    reviewedCommands === undefined ? null : new Map(Object.entries(reviewedCommands));
  if (
    selected &&
    (selected.size > MAX_BIN_TOOLS ||
      [...selected].some(
        ([command, pkg]) =>
          !PACKAGE_BIN.test(command) || !/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/.test(pkg),
      ))
  )
    throw new Error('Invalid reviewed npm build command selection');
  const modules = path.join(workspace, 'node_modules');
  if (!existsSync(modules)) {
    if (selected?.size) throw new Error('Reviewed npm build command unavailable');
    return 0;
  }
  const stat = lstatSync(modules);
  if (!stat.isDirectory() || stat.isSymbolicLink() || realpathSync(modules) !== modules)
    throw new Error('Unsafe temporary npm modules directory');
  const bins = path.join(modules, '.bin');
  if (existsSync(bins)) throw new Error('Untrusted pre-existing npm executable directory');
  const packages: { dir: string; expected: string }[] = [];
  for (const name of readdirSync(modules).sort()) {
    if (name.startsWith('@')) {
      if (!/^@[a-z0-9._-]+$/.test(name)) throw new Error('Invalid npm package scope');
      const scope = path.join(modules, name);
      const s = lstatSync(scope);
      if (!s.isDirectory() || s.isSymbolicLink()) throw new Error('Unsafe npm scope');
      for (const child of readdirSync(scope).sort()) {
        if (!/^[a-z0-9._-]+$/.test(child)) throw new Error('Invalid scoped npm package');
        packages.push({ dir: path.join(scope, child), expected: name + '/' + child });
      }
    } else if (/^[a-z0-9._-]+$/.test(name) && !name.startsWith('.')) {
      packages.push({ dir: path.join(modules, name), expected: name });
    }
  }
  let count = 0;
  for (const item of packages) {
    const directory = lstatSync(item.dir);
    if (!directory.isDirectory() || directory.isSymbolicLink())
      throw new Error('Unsafe installed npm package');
    const manifest = path.join(item.dir, 'package.json');
    if (!existsSync(manifest)) continue;
    const source = lstatSync(manifest);
    if (
      !source.isFile() ||
      source.isSymbolicLink() ||
      source.nlink !== 1 ||
      source.size > 64 * 1024 ||
      source.uid !== process.getuid?.()
    )
      throw new Error('Unsafe installed npm package manifest');
    const data: unknown = JSON.parse(readFileSync(manifest, 'utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data))
      throw new Error('Invalid installed package manifest');
    const pkg = data as Record<string, unknown>;
    if (pkg.name !== item.expected) throw new Error('Installed package identity mismatch');
    if (pkg.bin === undefined) continue;
    const declared: unknown =
      typeof pkg.bin === 'string' ? { [item.expected.split('/').at(-1)!]: pkg.bin } : pkg.bin;
    if (
      !declared ||
      typeof declared !== 'object' ||
      Array.isArray(declared) ||
      Object.keys(declared).length > 16
    )
      throw new Error('Invalid npm package bin map');
    for (const [command, raw] of Object.entries(declared)) {
      if (selected && selected.get(command) !== item.expected) continue;
      if (!PACKAGE_BIN.test(command) || typeof raw !== 'string')
        throw new Error('Invalid npm command declaration');
      const clean = raw.startsWith('./') ? raw.slice(2) : raw;
      const parts = clean.split('/');
      if (
        parts.length > 8 ||
        parts.some(
          (part) => !part || part === '.' || part === '..' || !/^[a-zA-Z0-9._-]+$/.test(part),
        )
      )
        throw new Error('Unsafe npm bin target');
      const target = path.join(item.dir, ...parts);
      const targetStat = lstatSync(target);
      if (
        !targetStat.isFile() ||
        targetStat.isSymbolicLink() ||
        targetStat.nlink !== 1 ||
        targetStat.uid !== process.getuid?.() ||
        realpathSync(target) !== target
      )
        throw new Error('Unsafe npm bin entrypoint');
      count++;
      if (count > MAX_BIN_TOOLS) throw new Error('npm build bin command budget exceeded');
      const fd = openSync(target, constants.O_RDONLY | constants.O_NOFOLLOW);
      let isNode = /\.(?:cjs|mjs|js)$/.test(target);
      try {
        const prefix = Buffer.alloc(128);
        const amount = readSync(fd, prefix, 0, 128, 0);
        if (/^#![^\n]*\bnode\b/.test(prefix.toString('utf8', 0, amount))) isNode = true;
      } finally {
        closeSync(fd);
      }
      if (!isNode && (targetStat.mode & 0o111) === 0)
        throw new Error('Npm executable lacks execute permission');
      if (!existsSync(bins)) mkdirSync(bins, { mode: 0o700 });
      const commandScript =
        '#!' +
        PREFIX +
        '/bin/sh\nexec ' +
        (isNode ? shellQuote(PREFIX + '/bin/node') + ' ' : '') +
        shellQuote(target) +
        ' "$@"\n';
      writeFileSync(path.join(bins, command), commandScript, { flag: 'wx', mode: 0o700 });
    }
  }
  if (selected && count !== selected.size)
    throw new Error('Reviewed npm build command unavailable');
  return count;
}

/** Explicit, candidate-pinned build. Published dist is not activated here. */
export class NodeBuildPreparer {
  private readonly projects: NodeProjectHost;
  private readonly projectRoot: string;
  private readonly releaseInUse: (projectId: string, release: string) => boolean;
  private readonly execute: RunBuild;
  constructor(
    projects: NodeProjectHost,
    projectRoot: string,
    releaseInUse: (projectId: string, release: string) => boolean,
    execute: RunBuild = runBuild,
  ) {
    this.projects = projects;
    this.projectRoot = projectRoot;
    this.releaseInUse = releaseInUse;
    this.execute = execute;
  }

  buildScript(projectId: string, releaseId: string): string {
    const source = this.projects.release(projectId, releaseId);
    if (!source.plan.commands.build) throw new Error('Node candidate does not require build');
    const manifest = JSON.parse(source.source.manifest) as { scripts: { build: string } };
    return manifest.scripts.build;
  }

  verifyBuilt(
    projectId: string,
    releaseId: string,
  ): {
    release: string;
    entries: number;
    bytes: number;
    verified: true;
  } {
    if (!RELEASE.test(releaseId)) throw new RangeError('Invalid Node build release');
    const source = this.projects.release(projectId, releaseId);
    if (!source.plan.commands.build) throw new Error('Node release has no build');
    const filename = path.join(source.folder, 'dist', PROOF);
    const stat = lstatSync(filename);
    if (
      !stat.isFile() ||
      stat.isSymbolicLink() ||
      stat.nlink !== 1 ||
      stat.uid !== process.getuid?.() ||
      (stat.mode & 0o077) !== 0 ||
      stat.size > 2048
    )
      throw new Error('Untrusted Node build proof');
    const fd = openSync(filename, constants.O_RDONLY | constants.O_NOFOLLOW);
    let contents: string;
    try {
      const live = fstatSync(fd);
      if (live.ino !== stat.ino || live.dev !== stat.dev || live.size !== stat.size)
        throw new Error('Node build proof changed');
      contents = readFileSync(fd, 'utf8');
    } finally {
      closeSync(fd);
    }
    const proof: unknown = JSON.parse(contents);
    if (!proof || typeof proof !== 'object' || Array.isArray(proof))
      throw new Error('Invalid Node build proof');
    const p = proof as Record<string, unknown>;
    if (
      Object.keys(p).sort().join(',') !==
        'bytes,entries,lockDigest,manifestDigest,owner,release,schema,sourceDigest,treeDigest' ||
      p.schema !== 1 ||
      p.owner !== 'pockethost-node-build' ||
      p.release !== releaseId ||
      p.lockDigest !== digest(source.source.lock) ||
      p.manifestDigest !== digest(source.source.manifest) ||
      p.sourceDigest !== digest(source.source.server)
    )
      throw new Error('Node build proof does not match release');
    const output = outputProof(path.join(source.folder, 'dist'));
    if (
      output.treeDigest !== p.treeDigest ||
      output.bytes !== p.bytes ||
      output.entries !== p.entries
    )
      throw new Error('Node build artifact integrity mismatch');
    return { release: releaseId, entries: output.entries, bytes: output.bytes, verified: true };
  }

  /** Bounded, read-only artifact inventory for review before owned deployment. */
  inspectBuilt(
    projectId: string,
    releaseId: string,
  ): {
    release: string;
    entries: number;
    bytes: number;
    files: string[];
    truncated: boolean;
  } {
    const verified = this.verifyBuilt(projectId, releaseId);
    const dist = path.join(this.projects.release(projectId, releaseId).folder, 'dist');
    const pending = [{ directory: dist, prefix: '' }];
    const files: string[] = [];
    let fileCount = 0;
    while (pending.length) {
      const { directory, prefix } = pending.pop()!;
      for (const name of readdirSync(directory).sort()) {
        if (directory === dist && name === PROOF) continue;
        const location = path.join(directory, name);
        const stat = lstatSync(location);
        if (stat.isSymbolicLink() || (!stat.isDirectory() && !stat.isFile()))
          throw new Error('Node build artifact changed during inspection');
        const relative = prefix ? prefix + '/' + name : name;
        if (relative.length > 256)
          throw new Error('Node build artifact path exceeds preview limit');
        if (stat.isDirectory()) {
          pending.push({ directory: location, prefix: relative });
        } else {
          fileCount++;
          if (files.length < 24) files.push(relative);
        }
        if (fileCount > MAX_ENTRIES) throw new Error('Node build artifact inventory exceeds limit');
      }
    }
    files.sort();
    // Defend against mutations between the initial proof and listing.
    this.verifyBuilt(projectId, releaseId);
    return {
      release: releaseId,
      entries: verified.entries,
      bytes: verified.bytes,
      files,
      truncated: fileCount > files.length,
    };
  }

  async prepare(
    projectId: string,
    releaseId: string,
    approved: boolean,
  ): Promise<{
    release: string;
    entries: number;
    bytes: number;
    prepared: true;
  }> {
    if (approved !== true) throw new Error('Explicit owned Node build approval required');
    if (!RELEASE.test(releaseId)) throw new RangeError('Invalid Node build release');
    if (this.projects.inspect(projectId).candidateRelease !== releaseId)
      throw new Error('Node candidate changed before build');
    const source = this.projects.release(projectId, releaseId);
    if (!source.plan.commands.build) throw new Error('Node build not required');
    if (this.releaseInUse(projectId, releaseId) !== false)
      throw new Error('Active or unknown Node release cannot be built');
    if (source.plan.dependencyCount > 0)
      new NodeDependencyPreparer(this.projects, this.projectRoot, () => true).verifyPrepared(
        projectId,
        releaseId,
      );
    privateDir(this.projectRoot);
    privateDir(source.projectFolder);
    privateDir(source.folder);

    const lock = path.join(this.projectRoot, LOCK_NAME);
    const fd = openSync(lock, 'wx', 0o600);
    closeSync(fd);
    let workspace: string | null = null;
    let completionUnknown = false;
    try {
      if (
        this.projects.inspect(projectId).candidateRelease !== releaseId ||
        this.releaseInUse(projectId, releaseId) !== false
      )
        throw new Error('Node build candidate changed during admission');
      const current = this.projects.release(projectId, releaseId);
      if (existsSync(path.join(current.folder, 'dist')))
        throw new Error('Existing or ambiguous Node build artifact refused');
      if (current.plan.dependencyCount > 0)
        new NodeDependencyPreparer(this.projects, this.projectRoot, () => true).verifyPrepared(
          projectId,
          releaseId,
        );
      const directory = path.join(current.projectFolder, '.node-build-' + randomUUID());
      mkdirSync(directory, { mode: 0o700 });
      workspace = directory;
      for (const [name, contents] of [
        ['package.json', current.source.manifest],
        ['package-lock.json', current.source.lock],
        ['server.mjs', current.source.server],
      ] as const)
        writeFileSync(path.join(workspace, name), contents, { flag: 'wx', mode: 0o600 });
      // Recreate only attested text source files in the disposable workspace.
      // The live release retains the immutable originals under its proof.
      for (const [name, contents] of Object.entries(current.source.extraFiles ?? {})) {
        const filename = path.join(workspace, name);
        mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
        writeFileSync(filename, contents, { flag: 'wx', mode: 0o600 });
      }
      for (const [name, encoded] of Object.entries(current.source.assetFiles ?? {})) {
        const filename = path.join(workspace, name);
        mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
        writeFileSync(filename, decodeNodeAsset(name, encoded), { flag: 'wx', mode: 0o600 });
      }
      if (current.plan.dependencyCount > 0) {
        const published = path.join(current.folder, 'node_modules');
        const copied = path.join(workspace, 'node_modules');
        cpSync(published, copied, {
          recursive: true,
          force: false,
          errorOnExist: true,
          dereference: false,
        });
        // A copy can change or gain links during filesystem traversal.
        // Fail closed before executing a build against those bytes.
        verifyCopiedNodePackages(published, copied);
        // The original release packages must remain unchanged after the copy.
        new NodeDependencyPreparer(this.projects, this.projectRoot, () => true).verifyPrepared(
          projectId,
          releaseId,
        );
      }
      stageNodeBuildBinaries(workspace);
      await this.execute(workspace);
      if (
        readFileSync(path.join(workspace, 'package.json'), 'utf8') !== current.source.manifest ||
        readFileSync(path.join(workspace, 'package-lock.json'), 'utf8') !== current.source.lock ||
        readFileSync(path.join(workspace, 'server.mjs'), 'utf8') !== current.source.server
      )
        throw new Error('Node build modified verified source input');
      for (const [name, contents] of Object.entries(current.source.extraFiles ?? {})) {
        if (readFileSync(path.join(workspace, name), 'utf8') !== contents)
          throw new Error('Node build modified verified extra source');
      }
      for (const [name, encoded] of Object.entries(current.source.assetFiles ?? {})) {
        const filename = path.join(workspace, name);
        const currentStat = lstatSync(filename);
        if (
          !currentStat.isFile() ||
          currentStat.isSymbolicLink() ||
          currentStat.nlink !== 1 ||
          !readFileSync(filename).equals(decodeNodeAsset(name, encoded))
        )
          throw new Error('Node build modified verified binary asset');
      }
      const dist = path.join(workspace, 'dist');
      if (existsSync(path.join(dist, PROOF)))
        throw new Error('Build output contains reserved proof filename');
      const proof = outputProof(dist);
      if (
        this.projects.inspect(projectId).candidateRelease !== releaseId ||
        this.releaseInUse(projectId, releaseId) !== false
      )
        throw new Error('Node candidate changed during build');
      this.projects.release(projectId, releaseId);
      if (current.plan.dependencyCount > 0)
        new NodeDependencyPreparer(this.projects, this.projectRoot, () => true).verifyPrepared(
          projectId,
          releaseId,
        );
      writeFileSync(
        path.join(dist, PROOF),
        JSON.stringify({
          schema: 1,
          owner: 'pockethost-node-build',
          release: releaseId,
          lockDigest: digest(current.source.lock),
          manifestDigest: digest(current.source.manifest),
          sourceDigest: digest(current.source.server),
          ...proof,
        }) + '\n',
        { flag: 'wx', mode: 0o600 },
      );
      const published = path.join(current.folder, 'dist');
      renameSync(dist, published);
      try {
        this.verifyBuilt(projectId, releaseId);
      } catch (error) {
        rmSync(published, { recursive: true, force: true });
        throw error;
      }
      return { release: releaseId, entries: proof.entries, bytes: proof.bytes, prepared: true };
    } catch (error) {
      completionUnknown = error instanceof BuildCompletionUnknown;
      throw error;
    } finally {
      if (!completionUnknown) {
        if (workspace) rmSync(workspace, { recursive: true, force: true });
        rmSync(lock, { force: true });
      }
    }
  }
}
