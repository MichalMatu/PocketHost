import os from 'node:os';
import path from 'node:path';
import { lstatSync, mkdirSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { PythonProjectHost } from './python-project-host.ts';
import { PythonRunitUnit } from './python-runit-unit.ts';
import { PythonRunitLifecycle, type PythonLifecycleEffects } from './python-runit-lifecycle.ts';
import { TermuxServiceAdmin } from './termux-service-admin.ts';
import { acquireStandaloneLifecycleLock } from './termux-file-attestation.ts';
import { absent, atomic, checkedDirectory, privateText } from './node-runit-storage.ts';
import { readRunitRegistry } from './termux-runit-registry.ts';
import { digest, portFree, readUnitStatusAsync } from './node-runit-probes.ts';
import { retireStoppedPython, verifyArchiveReleases } from './python-project-retirement.ts';
import { closePythonTraffic, readPythonTraffic } from './python-traffic.ts';
import type { Exec } from './termux-admin.ts';
import { inspectPythonProjectData, preparePythonProjectData } from './python-project-data.ts';
import { launchPythonRelease, type PythonReleaseLaunchSpec } from './python-release-launcher.ts';
import {
  capturePythonDataSnapshot,
  listPythonDataSnapshots,
  stagePythonDataSnapshot,
  verifyPythonDataSnapshot,
} from './python-data-snapshot.ts';

const PREFIX = '/data/data/com.termux/files/usr';
const RUNTIME = '.pockethost-python-runtime.json';
const RELEASE = /^r-[a-f0-9]{32}$/;
const HASH = /^[a-f0-9]{64}$/;

// Distinct from the existing Node reservation pool 19300-19331.
export const PYTHON_FIRST_PORT = 19400;
export const PYTHON_PORT_COUNT = 32;

interface RuntimeRecord {
  schema: 1;
  id: string;
  port: number;
  selected: string;
  digest: string;
  lastGood: string | null;
  previousGood: string | null;
  phase: 'pending' | 'selected';
  dataDirectories: string[];
}

interface RuntimeOptions {
  projectRoot?: string;
  snapshotRoot?: string;
  serviceRoot?: string;
  logRoot?: string;
  registerFile?: string;
  container: string;
  admin?: TermuxServiceAdmin;
  lifecycleEffects?: PythonLifecycleEffects;
  free?: typeof portFree;
  initialize?: typeof launchPythonRelease;
  retirementRun?: Exec;
}

function specDigest(spec: PythonReleaseLaunchSpec): string {
  return digest(JSON.stringify(spec) + '\n');
}

/** Project-owned runtime orchestration; runit remains the only supervisor.
 * A pending project transition or uncertain lifecycle cannot be treated as a
 * successful deployment. Port reservations survive stopped sessions.
 */
export class PythonProjectRuntime {
  private readonly root: string;
  private readonly snapshotRoot: string;
  private readonly services: string;
  private readonly logsRoot: string;
  private readonly unitStatus: typeof readUnitStatusAsync;
  private readonly retirementRun: Exec | undefined;
  private readonly registerFile: string;
  private readonly container: string;
  private readonly projects: PythonProjectHost;
  private readonly units: PythonRunitUnit;
  private readonly admin: TermuxServiceAdmin;
  private readonly lifecycle: PythonRunitLifecycle;
  private readonly free: typeof portFree;
  private readonly initializeRelease: typeof launchPythonRelease;

  constructor(options: RuntimeOptions) {
    this.root = options.projectRoot ?? path.join(os.homedir(), 'PocketHost-PythonProjects');
    this.snapshotRoot =
      options.snapshotRoot ??
      path.join(os.homedir(), '.local/state/pockethost/python-project-data-snapshots');
    this.services = options.serviceRoot ?? path.join(PREFIX, 'var/service');
    this.logsRoot = options.logRoot ?? path.join(PREFIX, 'var/log/sv');
    this.unitStatus = options.lifecycleEffects?.status ?? readUnitStatusAsync;
    this.retirementRun = options.retirementRun;
    this.registerFile =
      options.registerFile ??
      path.join(os.homedir(), '.local/state/pockethost/h3-runit-registry.json');
    this.container = options.container;
    if (!/^[a-z][a-z0-9-]{0,62}$/.test(this.container))
      throw new Error('Expected qualified Python profile');
    this.projects = new PythonProjectHost(this.root);
    const admin = options.admin ?? new TermuxServiceAdmin(this.services, this.registerFile);
    this.admin = admin;
    this.units = new PythonRunitUnit(this.services, this.logsRoot, admin);
    this.lifecycle = new PythonRunitLifecycle(
      this.services,
      this.units,
      admin,
      options.lifecycleEffects,
    );
    this.free = options.free ?? portFree;
    this.initializeRelease = options.initialize ?? launchPythonRelease;
  }

  private folder(id: string): string {
    this.projects.inspect(id);
    return path.join(this.root, id);
  }

  private record(id: string): RuntimeRecord | null {
    const file = path.join(this.folder(id), RUNTIME);
    if (absent(file)) {
      if (!absent(path.join(this.services, id)))
        throw new Error('Unowned Python service collision');
      return null;
    }
    const state = JSON.parse(privateText(file)) as RuntimeRecord;
    if (
      state.schema !== 1 ||
      state.id !== id ||
      !Number.isInteger(state.port) ||
      state.port < PYTHON_FIRST_PORT ||
      state.port >= PYTHON_FIRST_PORT + PYTHON_PORT_COUNT ||
      !RELEASE.test(state.selected) ||
      !HASH.test(state.digest) ||
      (state.lastGood !== null && !RELEASE.test(state.lastGood)) ||
      (state.previousGood !== null && !RELEASE.test(state.previousGood)) ||
      !['pending', 'selected'].includes(state.phase) ||
      !Array.isArray(state.dataDirectories) ||
      state.dataDirectories.length > 32
    )
      throw new Error('Unverified Python project runtime');
    return state;
  }

  private write(state: RuntimeRecord): void {
    atomic(this.folder(state.id), RUNTIME, JSON.stringify(state) + '\n');
  }

  private selected(id: string): RuntimeRecord {
    const state = this.record(id);
    if (
      !state ||
      state.phase !== 'selected' ||
      !absent(path.join(this.root, '.retired', id)) ||
      this.units.verify(id).configDigest !== state.digest
    )
      throw new Error('Python project transition requires reconciliation');
    return state;
  }

  private async locked<T>(id: string, operation: () => Promise<T>): Promise<T> {
    const folder = this.folder(id);
    const releaseRoot = acquireStandaloneLifecycleLock(path.join(this.root, RUNTIME));
    try {
      this.folder(id);
      if (!absent(path.join(this.root, '.retired', id)))
        throw new Error('Python archive requires reconciliation');
      const releaseProject = acquireStandaloneLifecycleLock(path.join(folder, RUNTIME));
      try {
        return await operation();
      } finally {
        releaseProject();
      }
    } finally {
      releaseRoot();
    }
  }

  /** Never-prepared, never-provisioned projects only. Keep the entire private tree. */
  archiveUnprovisioned(
    id: string,
    expectedName: string,
    expectedCreatedAt: string,
    approved: boolean,
    expectedCandidate: string | null,
  ) {
    const folder = this.folder(id);
    const unlock = acquireStandaloneLifecycleLock(path.join(this.root, RUNTIME));
    try {
      const current = this.projects.inspect(id);
      if (
        approved !== true ||
        current.name !== expectedName ||
        current.createdAt !== expectedCreatedAt ||
        current.candidateRelease !== expectedCandidate ||
        this.record(id) !== null ||
        readRunitRegistry(this.registerFile).some((entry) => entry.name === id) ||
        readdirSync(folder).sort().join(',') !== '.pockethost-python.json,data,releases' ||
        readdirSync(path.join(folder, 'data')).length !== 0
      )
        throw new Error('Only an exact unprovisioned Python project can be archived');
      // The root lock is also the source/prepare lock (directory-scoped).
      // Do not move prepared or partial releases with possible live processes.
      const releases = this.projects.releaseIds(id);
      if (
        expectedCandidate === null ? releases.length !== 0 : !releases.includes(expectedCandidate)
      )
        throw new Error('Python archive source inventory changed');
      for (const release of releases) {
        const root = path.join(folder, 'releases', release);
        if (
          readdirSync(root).sort().join(',') !==
            '.pockethost-python-source.json,environment.json,source' ||
          this.projects.inspectRelease(id, release, this.container).preparation !== 'not-prepared'
        )
          throw new Error('Python archive requires untouched source releases');
      }
      const archive = path.join(this.root, '.retired');
      if (absent(archive)) mkdirSync(archive, { mode: 0o700 });
      checkedDirectory(archive);
      if ((lstatSync(archive).mode & 0o077) !== 0)
        throw new Error('Unsafe Python archive directory');
      const target = path.join(archive, id);
      if (!absent(target)) throw new Error('Python archive already exists');
      const before = lstatSync(folder);
      renameSync(folder, target);
      const after = lstatSync(target);
      if (!absent(folder) || before.ino !== after.ino || before.dev !== after.dev)
        throw new Error('Python archive readback failed');
      return { archived: id };
    } finally {
      unlock();
    }
  }

  /** Provisioned projects must be stopped; never stop them as part of archive. */
  async archiveProvisioned(
    id: string,
    expectedName: string,
    expectedCreatedAt: string,
    approved: boolean,
    expectedCandidate: string | null,
    expectedActiveRelease: string,
  ) {
    const folder = this.folder(id);
    const unlock = acquireStandaloneLifecycleLock(path.join(this.root, RUNTIME));
    try {
      const project = this.projects.inspect(id);
      const state = this.selected(id);
      if (
        approved !== true ||
        project.name !== expectedName ||
        project.createdAt !== expectedCreatedAt ||
        project.candidateRelease !== expectedCandidate ||
        state.selected !== expectedActiveRelease ||
        (await this.lifecycle.status(id)) !== 'stopped' ||
        specDigest(this.spec(id, state.selected, state.port)) !== state.digest
      )
        throw new Error('Python archive requires exact verified stopped project');
      verifyArchiveReleases(this.projects, folder, id, this.container, state.port, [
        state.selected,
        state.lastGood,
        state.previousGood,
        expectedCandidate,
      ]);
      // Flush and detach the owned collector before retaining the whole project tree.
      await closePythonTraffic(folder);
      return await retireStoppedPython({
        root: this.root,
        id,
        serviceRoot: this.services,
        logRoot: this.logsRoot,
        registerFile: this.registerFile,
        units: this.units,
        port: state.port,
        expectedDigest: state.digest,
        activeRelease: state.selected,
        candidateRelease: expectedCandidate,
        status: this.unitStatus,
        free: this.free,
        ...(this.retirementRun ? { run: this.retirementRun } : {}),
      });
    } finally {
      unlock();
    }
  }

  private async reservePort(): Promise<number> {
    const reserved = new Set<number>();
    for (const project of this.projects.list()) {
      const current = this.record(project.id);
      if (!current) continue;
      if (reserved.has(current.port)) throw new Error('Python port reservation collision');
      reserved.add(current.port);
    }
    for (let port = PYTHON_FIRST_PORT; port < PYTHON_FIRST_PORT + PYTHON_PORT_COUNT; port++) {
      if (!reserved.has(port) && (await this.free(port))) return port;
    }
    throw new Error('No unreserved Python project port');
  }

  private spec(id: string, release: string, port: number): PythonReleaseLaunchSpec {
    return this.projects.launchSpec(id, release, port, this.container);
  }

  private verify(id: string, release: string, spec: PythonReleaseLaunchSpec): void {
    if (specDigest(this.spec(id, release, spec.port)) !== specDigest(spec))
      throw new Error('Prepared Python release changed');
  }

  private async initialize(id: string, release: string, spec: PythonReleaseLaunchSpec) {
    if (spec.runtime.initializationArgs === null) return;
    if (!(await this.free(spec.port))) throw new Error('Python initialization port occupied');
    const root = path.dirname(spec.sourceRoot);
    const marker = path.join(root, '.python-initialize-session.jsonl');
    const receipt = path.join(root, '.python-initialized.json');
    if (!absent(marker) || !absent(receipt))
      throw new Error('Python initialization requires reconciliation');
    this.verify(id, release, spec);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60000);
    let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        this.initializeRelease({ ...spec, phase: 'initialize' }, marker, controller.signal),
        new Promise<never>((_, reject) => {
          deadline = setTimeout(
            () => reject(new Error('Python initialization termination unverified')),
            75000,
          );
        }),
      ]);
      if (
        controller.signal.aborted ||
        result.code !== 0 ||
        !absent(marker) ||
        !(await this.free(spec.port))
      )
        throw new Error('Python initialization failed or remains unverified');
      this.verify(id, release, spec);
      writeFileSync(receipt, JSON.stringify({ digest: specDigest(spec) }) + '\n', {
        flag: 'wx',
        mode: 0o600,
        flush: true,
      });
    } finally {
      clearTimeout(timeout);
      clearTimeout(deadline);
    }
  }

  async provision(id: string, release: string, directories: readonly string[], approved: boolean) {
    return this.locked(id, async () => {
      if (
        approved !== true ||
        this.projects.inspect(id).candidateRelease !== release ||
        this.record(id)
      )
        throw new Error('Python project provisioning not approved or already attempted');
      const port = await this.reservePort();
      const spec = this.spec(id, release, port);
      const state: RuntimeRecord = {
        schema: 1,
        id,
        port,
        selected: release,
        digest: specDigest(spec),
        lastGood: null,
        previousGood: null,
        phase: 'pending',
        dataDirectories: [...directories],
      };
      this.write(state);
      preparePythonProjectData(spec, directories);
      await this.initialize(id, release, spec);
      if (!(await this.free(port))) throw new Error('Reserved Python port became occupied');
      const unlock = acquireStandaloneLifecycleLock(this.registerFile);
      try {
        const unit = this.units.provision(id, spec, () => this.verify(id, release, spec));
        if (unit.configDigest !== state.digest) throw new Error('Python unit digest mismatch');
      } finally {
        unlock();
      }
      state.phase = 'selected';
      this.write(state);
      return this.status(id);
    });
  }

  private async switchLocked(
    state: RuntimeRecord,
    release: string,
    compatibleData: boolean,
    initialize: boolean,
  ): Promise<void> {
    if (compatibleData !== true || (await this.lifecycle.status(state.id)) !== 'stopped')
      throw new Error(
        'Python release change requires stopped service and reviewed data compatibility',
      );
    const previous = this.spec(state.id, state.selected, state.port);
    const next = this.spec(state.id, release, state.port);
    if (
      specDigest(previous) !== state.digest ||
      JSON.stringify(previous.data) !== JSON.stringify(next.data) ||
      previous.dataRoot !== next.dataRoot
    )
      throw new Error('Python release data contract changed');
    state.phase = 'pending';
    this.write(state);
    preparePythonProjectData(next, state.dataDirectories);
    if (initialize) await this.initialize(state.id, release, next);
    const unlock = acquireStandaloneLifecycleLock(this.registerFile);
    try {
      state.digest = await this.lifecycle.switchStoppedRelease(
        state.id,
        true,
        state.digest,
        next,
        () => this.verify(state.id, release, next),
      );
    } finally {
      unlock();
    }
    if (state.digest !== specDigest(next))
      throw new Error('Python selected release digest mismatch');
    state.selected = release;
    state.phase = 'selected';
    this.write(state);
  }

  async select(id: string, release: string, compatibleData: boolean, initialize = false) {
    return this.locked(id, async () => {
      const state = this.selected(id);
      if (this.projects.inspect(id).candidateRelease !== release || state.selected === release)
        throw new Error('Python release is not a new candidate');
      await this.switchLocked(state, release, compatibleData, initialize);
      return this.status(id);
    });
  }

  async rollback(id: string, compatibleData: boolean) {
    return this.locked(id, async () => {
      const state = this.selected(id);
      const prior = state.lastGood !== state.selected ? state.lastGood : state.previousGood;
      if (!prior || prior === state.selected) throw new Error('No prior verified Python release');
      // Release rollback does not roll back SQLite or execute old migrations.
      await this.switchLocked(state, prior, compatibleData, false);
      return this.status(id);
    });
  }

  private good(state: RuntimeRecord): void {
    if (state.lastGood !== state.selected) {
      state.previousGood = state.lastGood;
      state.lastGood = state.selected;
      this.write(state);
    }
  }

  async start(id: string, approved: boolean) {
    return this.locked(id, async () => {
      const state = this.selected(id);
      const spec = this.spec(id, state.selected, state.port);
      if (specDigest(spec) !== state.digest) throw new Error('Selected Python release changed');
      await this.lifecycle.start(id, approved, () => this.verify(id, state.selected, spec));
      this.good(state);
      return this.status(id);
    });
  }

  async recoverAndStart(id: string, expectedRelease: string, approved: boolean) {
    return this.locked(id, async () => {
      const state = this.selected(id);
      const spec = this.spec(id, state.selected, state.port);
      if (
        approved !== true ||
        state.selected !== expectedRelease ||
        state.lastGood !== state.selected ||
        specDigest(spec) !== state.digest
      )
        throw new Error('Python recovery requires the exact last good release');
      await this.lifecycle.recoverAndStart(id, approved, () =>
        this.verify(id, state.selected, spec),
      );
      return this.status(id);
    });
  }

  async recover(id: string): Promise<boolean> {
    return this.locked(id, async () => {
      const current = this.record(id);
      if (!current || current.phase !== 'selected') return false;
      const state = this.selected(id);
      if (state.lastGood !== state.selected) return false;
      const spec = this.spec(id, state.selected, state.port);
      if (specDigest(spec) !== state.digest) throw new Error('Selected Python release changed');
      return this.lifecycle.recover(id, () => this.verify(id, state.selected, spec));
    });
  }

  async restart(id: string, approved: boolean) {
    return this.locked(id, async () => {
      const state = this.selected(id);
      const spec = this.spec(id, state.selected, state.port);
      if (specDigest(spec) !== state.digest) throw new Error('Selected Python release changed');
      await this.lifecycle.restart(id, approved, () => this.verify(id, state.selected, spec));
      this.good(state);
      return this.status(id);
    });
  }

  async stop(id: string, approved: boolean) {
    return this.locked(id, async () => {
      this.selected(id);
      await this.lifecycle.stop(id, approved);
      return this.status(id);
    });
  }

  async snapshotData(id: string, expectedRelease: string, approved: boolean) {
    return this.locked(id, async () => {
      const state = this.selected(id);
      if (approved !== true || state.selected !== expectedRelease)
        throw new Error('Python data snapshot not approved or release changed');
      const spec = this.spec(id, state.selected, state.port);
      const assertOffline = async () => {
        if (
          this.selected(id).digest !== state.digest ||
          specDigest(spec) !== state.digest ||
          (await this.lifecycle.status(id)) !== 'stopped'
        )
          throw new Error('Python data snapshot requires verified stopped runtime');
        this.verify(id, state.selected, spec);
      };
      return capturePythonDataSnapshot(
        spec,
        state.dataDirectories,
        id,
        state.selected,
        this.snapshotRoot,
        assertOffline,
      );
    });
  }

  listSnapshots(id: string) {
    this.projects.inspect(id);
    return listPythonDataSnapshots(this.snapshotRoot, id);
  }

  verifySnapshot(id: string, snapshot: string) {
    this.projects.inspect(id);
    return verifyPythonDataSnapshot(this.snapshotRoot, id, snapshot);
  }

  async stageSnapshot(id: string, snapshot: string, approved: boolean) {
    return this.locked(id, async () =>
      stagePythonDataSnapshot(this.snapshotRoot, id, snapshot, approved),
    );
  }

  async dataInventory(id: string) {
    return this.locked(id, async () => {
      const state = this.selected(id);
      if ((await this.lifecycle.status(id)) !== 'stopped')
        throw new Error('Python data inventory requires verified stopped runtime');
      const spec = this.spec(id, state.selected, state.port);
      if (specDigest(spec) !== state.digest) throw new Error('Selected Python release changed');
      const inventory = inspectPythonProjectData(spec, state.dataDirectories);
      if ((await this.lifecycle.status(id)) !== 'stopped')
        throw new Error('Python runtime changed during data inventory');
      return { release: state.selected, ...inventory };
    });
  }

  /** Recent unit log, not release-specific history. Reuse existing bounded redaction. */
  logs(id: string) {
    const before = this.selected(id);
    const result = this.admin.logs(id);
    if (this.selected(id).digest !== before.digest) throw new Error('Python log identity changed');
    return { projectId: id, activeRelease: before.selected, lines: result.lines };
  }

  /** The LAN adapter may use only an attested, ready project on its reserved port. */
  async applicationTarget(id: string): Promise<{ projectId: string; port: number } | null> {
    try {
      const before = this.selected(id);
      if (!(await this.lifecycle.ready(id, before.digest, before.port))) return null;
      const after = this.selected(id);
      return after.digest === before.digest &&
        after.selected === before.selected &&
        after.port === before.port
        ? { projectId: id, port: after.port }
        : null;
    } catch {
      return null;
    }
  }

  async resolveApplicationPort(port: number): Promise<{ projectId: string; port: number } | null> {
    if (
      !Number.isInteger(port) ||
      port < PYTHON_FIRST_PORT ||
      port >= PYTHON_FIRST_PORT + PYTHON_PORT_COUNT
    )
      return null;
    try {
      const matches = this.projects
        .list()
        .filter((project) => this.record(project.id)?.port === port);
      if (matches.length !== 1) return null;
      const target = await this.applicationTarget(matches[0]!.id);
      return target?.port === port ? target : null;
    } catch {
      return null;
    }
  }

  async traffic(id: string, url: string, listening: (port: number | null) => number | null) {
    const folder = this.folder(id);
    const project = await this.status(id);
    return readPythonTraffic(
      folder,
      url,
      project.state === 'running' && listening(project.port) !== null,
    );
  }

  async status(id: string) {
    const project = this.projects.inspect(id);
    try {
      const state = this.record(id);
      if (!absent(path.join(this.root, '.retired', id)))
        throw new Error('Python archive requires reconciliation');
      if (!state)
        return {
          ...project,
          state: 'not-provisioned' as const,
          port: null,
          activeRelease: null,
          lastGoodRelease: null,
          previousGoodRelease: null,
          metrics: null,
        };
      const observed =
        state.phase === 'selected' && this.units.verify(id).configDigest === state.digest
          ? await this.lifecycle.observeStatus(id, state.digest)
          : { state: 'unknown' as const, metrics: null };
      return {
        ...project,
        ...observed,
        port: state.port,
        activeRelease: state.selected,
        lastGoodRelease: state.lastGood,
        previousGoodRelease: state.previousGood,
      };
    } catch {
      return {
        ...project,
        state: 'unknown' as const,
        port: null,
        activeRelease: null,
        lastGoodRelease: null,
        previousGoodRelease: null,
        metrics: null,
      };
    }
  }
}
