import {
  HOSTING_INSTALLED_LIMIT,
  HOSTING_STATIC_PORT_COUNT,
  HOSTING_STATIC_PORT_FIRST,
} from '../../shared/hosting-capacity.ts';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { assetName } from './site-asset-validation.ts';
import {
  validateName,
  type RecordOnDisk,
  type FleetProject,
  type FleetRelease,
} from './site-fleet-contract.ts';
export type {
  SiteDeployment,
  FleetProject,
  FleetFile,
  FleetRelease,
} from './site-fleet-contract.ts';
import { StaticProjectArchive } from './site-project-archive.ts';
import { backupStaticProject } from './site-project-backup.ts';
import { discardTraffic } from './traffic-store.mjs';
import { countStaticRelease } from './site-fleet-counts.ts';
import { packStaticZip } from './site-fleet-zip.ts';
import { writeAtomicReplacement } from './atomic-replacement.ts';
import { inspectHostingCatalog } from './hosting-catalog-inventory.ts';
import {
  directory,
  fileAt,
  requireRelease,
  readStaticSiteRecord,
  readStaticSiteLogs,
  stageStaticRelease,
  normalizeStaticRelease,
  type StaticReleaseInput,
} from './site-fleet-storage.ts';
import {
  SITE_SCRIPT,
  ticks,
  pidAbsent,
  owned,
  state,
  portFree,
  wait,
} from './site-fleet-runtime-probes.ts';
import {
  readRecoveryRecord,
  recoverySettingsView,
  updateRecoverySettings,
  recordStopIntent,
  finishRecoveryAttempt,
} from '../../shared/hosting-recovery-record.ts';
import {
  prepareVerifiedRecovery,
  recordRecoveredRunning,
  recordVerifiedRunning,
} from './hosting-recovery-boot.ts';
import os from 'node:os';
import path from 'node:path';

export const SITE_LIMIT = HOSTING_INSTALLED_LIMIT;
export const SITE_PORT_FIRST = HOSTING_STATIC_PORT_FIRST;
const SITE_PORT_COUNT = HOSTING_STATIC_PORT_COUNT;
const ROOT_NAME = 'PocketHost-UserSites';
const MARKER_NAME = '.pockethost-site.json';
const ID = /^site-[a-f0-9]{32}$/;
const RELEASE = /^r-[a-f0-9]{32}$/;
const MAX_FILE = 2 * 1024 * 1024;
const MAX_TOTAL = 8 * 1024 * 1024;
function atomic(folder: string, name: string, contents: string): void {
  const temporary = path.join(folder, '.' + randomUUID() + '.tmp');
  writeAtomicReplacement(temporary, path.join(folder, name), contents);
}
export class SiteFleetHost {
  private readonly root: string;
  private readonly firstPort: number;
  private queue: Promise<void> = Promise.resolve();

  constructor(root?: string, firstPort = SITE_PORT_FIRST) {
    this.root = root ?? path.join(realpathSync(os.homedir()), 'Projects', ROOT_NAME);
    if (!Number.isSafeInteger(firstPort) || firstPort < 1024 || firstPort + SITE_PORT_COUNT > 65535)
      throw new RangeError('Invalid site port pool');
    this.firstPort = firstPort;
  }
  private lock<T>(action: () => Promise<T> | T): Promise<T> {
    const result = this.queue.then(action, action);
    this.queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
  private ensureRoot(): void {
    directory(path.dirname(this.root));
    if (!existsSync(this.root)) mkdirSync(this.root, { mode: 0o700 });
    directory(this.root);
  }
  private ids(): string[] {
    if (!existsSync(this.root)) return [];
    directory(this.root);
    return readdirSync(this.root, { withFileTypes: true })
      .filter((item) => {
        if (!ID.test(item.name)) return false;
        if (!item.isDirectory() || item.isSymbolicLink())
          throw new Error('Unsafe site inventory entry');
        return true;
      })
      .map((item) => item.name)
      .sort();
  }
  private site(id: string): string {
    if (!ID.test(id)) throw new RangeError('Unknown site identifier');
    return path.join(this.root, id);
  }
  private record(id: string): RecordOnDisk {
    const folder = this.site(id);
    directory(this.root);
    return readStaticSiteRecord(folder, id, this.firstPort);
  }
  private save(id: string, record: RecordOnDisk): void {
    atomic(this.site(id), MARKER_NAME, JSON.stringify(record) + '\n');
  }
  private counts(id: string, release: string | null) {
    return release
      ? countStaticRelease(requireRelease(this.site(id), release))
      : { files: 0, bytes: 0 };
  }
  private details(id: string, item: RecordOnDisk): FleetProject {
    const stateNow = state(item, this.site(id));
    const live = stateNow === 'running';
    const counts = this.counts(id, item.activeRelease);
    const releaseRoot = path.join(this.site(id), 'releases');
    const releases = readdirSync(releaseRoot).filter((name) => RELEASE.test(name)).length;
    let memoryBytes: number | null = null;
    if (live && item.process) {
      try {
        const data = readFileSync('/proc/' + item.process.pid + '/status', 'utf8');
        const match = /^VmRSS:\s+(\d+)\s+kB/m.exec(data);
        if (match) memoryBytes = Number(match[1]) * 1024;
      } catch {
        /* Android may deny host metrics. */
      }
    }
    return {
      id,
      name: item.name,
      kind: 'static-site',
      state: stateNow,
      port: item.port,
      activeRelease: item.activeRelease,
      previousRelease: item.previousRelease,
      canRollback: item.previousRelease !== null,
      pid: live ? item.process!.pid : null,
      startTicks: live ? item.process!.ticks : null,
      fileCount: counts.files,
      bytes: counts.bytes,
      releases,
      memoryBytes,
      uptimeSeconds: live
        ? Math.max(0, Math.floor((Date.now() - Date.parse(item.process!.startedAt)) / 1000))
        : null,
      healthy: null,
      history: [...item.history].slice(-25).reverse(),
    };
  }
  list(): FleetProject[] {
    return this.ids().map((id) => this.details(id, this.record(id)));
  }
  catalogInventory() {
    return inspectHostingCatalog(this.ids(), (id) => this.inspect(id));
  }
  inspect(id: string): FleetProject {
    return this.details(id, this.record(id));
  }

  /** Read-only, bounded listing of the active release's owned static assets. */
  listActiveFiles(id: string): Array<{ name: string; bytes: number }> {
    const item = this.record(id);
    if (!item.activeRelease) return [];
    const root = requireRelease(this.site(id), item.activeRelease);
    const pending: Array<{ dir: string; prefix: string }> = [{ dir: root, prefix: '' }];
    const result: Array<{ name: string; bytes: number }> = [];
    let totalBytes = 0;
    while (pending.length) {
      const next = pending.pop()!;
      directory(next.dir);
      for (const entry of readdirSync(next.dir, { withFileTypes: true })) {
        const name = next.prefix + entry.name;
        const absolute = path.join(next.dir, entry.name);
        if (entry.isSymbolicLink()) throw new Error('Linked static asset rejected');
        if (entry.isDirectory()) {
          if (name.split('/').length >= 6) throw new Error('Owned asset depth exceeded');
          directory(absolute);
          pending.push({ dir: absolute, prefix: name + '/' });
        } else if (entry.isFile()) {
          assetName(name);
          const stat = lstatSync(absolute);
          if (stat.size > MAX_FILE || result.length >= 100 || (totalBytes += stat.size) > MAX_TOTAL)
            throw new Error('Owned asset budget exceeded');
          result.push({ name, bytes: stat.size });
        } else throw new Error('Unsafe static asset');
      }
    }
    return result.sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Export the exact active immutable release, not the mutable project root.
   * Every asset and parent directory is re-attested before being packed.
   */
  exportActiveZip(id: string): { release: string; archive: Buffer } {
    const item = this.record(id);
    if (!item.activeRelease) throw new RangeError('No active release to export');
    const assets = this.listActiveFiles(id);
    if (!assets.length) throw new Error('Active release contains no assets');
    const current = this.record(id);
    if (current.activeRelease !== item.activeRelease)
      throw new Error('Active release changed during inventory');
    const root = requireRelease(this.site(id), item.activeRelease);
    const files = assets.map((asset) => {
      const relative = assetName(asset.name);
      directory(path.dirname(path.join(root, relative)));
      const bytes = fileAt(root, relative);
      if (bytes.length !== asset.bytes) throw new Error('Active asset changed during export');
      return { name: relative, bytes };
    });
    if (this.record(id).activeRelease !== item.activeRelease)
      throw new Error('Active release changed during export');
    return { release: item.activeRelease, archive: packStaticZip(files) };
  }

  /** Read only the exact active homepage, never a caller-supplied file path. */
  readActiveHtml(id: string): { release: string | null; html: string | null } {
    const item = this.record(id);
    if (!item.activeRelease) return { release: null, html: null };
    const root = requireRelease(this.site(id), item.activeRelease);
    const bytes = fileAt(root, 'index.html');
    if (bytes.length > 32 * 1024)
      throw new RangeError('Homepage exceeds the quick HTML editor limit');
    return {
      release: item.activeRelease,
      html: new TextDecoder('utf-8', { fatal: true }).decode(bytes),
    };
  }

  /** Only physically present, verified owned releases are actionable. */
  listReleases(id: string): FleetRelease[] {
    const item = this.record(id);
    const root = path.join(this.site(id), 'releases');
    directory(root);
    return readdirSync(root)
      .filter((name) => RELEASE.test(name))
      .map((name) => {
        const folder = requireRelease(this.site(id), name);
        const { files, bytes } = this.counts(id, name);
        const published = item.history.find(
          (entry) => entry.action === 'publish' && entry.to === name,
        );
        return {
          id: name,
          createdAt: published?.at ?? statSync(folder).birthtime.toISOString(),
          fileCount: files,
          bytes,
          active: item.activeRelease === name,
          rollbackTarget: item.previousRelease === name,
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  }

  /**
   * A selected historical release becomes active without spawning processes
   * or modifying another project's directory. Old active is one-use undo.
   */
  async restoreRelease(id: string, release: string): Promise<FleetProject> {
    return this.lock(async () => {
      const item = this.record(id);
      const currentState = state(item, this.site(id));
      if (currentState === 'unknown') throw new Error('Process identity uncertain; restore denied');
      if (!RELEASE.test(release)) throw new RangeError('Invalid release identifier');
      if (release === item.activeRelease) throw new RangeError('Release is already active');
      requireRelease(this.site(id), release);
      this.counts(id, release);
      const previous = this.releaseState(item);
      const old = item.activeRelease;
      item.activeRelease = release;
      item.previousRelease = old;
      item.history = [
        ...item.history.slice(-31),
        {
          at: new Date().toISOString(),
          action: 'restore' as const,
          from: old,
          to: release,
        },
      ];
      this.save(id, item);
      if (currentState === 'running') await this.attestReleaseOrRevert(id, item, previous);
      return this.inspect(id);
    });
  }

  /**
   * Delete only an archived version, after checking its exact owned tree.
   * Active and immediate rollback targets are never eligible. A failed
   * metadata save attempts to restore the original archived directory.
   */
  async pruneRelease(id: string, release: string): Promise<FleetProject> {
    return this.lock(() => {
      const item = this.record(id);
      if (state(item, this.site(id)) === 'unknown')
        throw new Error('Process identity uncertain; prune denied');
      if (!RELEASE.test(release)) throw new RangeError('Invalid release identifier');
      if (release === item.activeRelease || release === item.previousRelease)
        throw new RangeError('Active or rollback-target release cannot be removed');
      const folder = requireRelease(this.site(id), release);
      this.counts(id, release);
      const quarantine = path.join(this.site(id), 'releases', '.prune-' + randomUUID());
      renameSync(folder, quarantine);
      try {
        const next: RecordOnDisk = {
          ...item,
          history: [
            ...item.history.slice(-31),
            {
              at: new Date().toISOString(),
              action: 'prune' as const,
              from: item.activeRelease,
              to: release,
            },
          ],
        };
        this.save(id, next);
      } catch (error) {
        renameSync(quarantine, folder);
        throw error;
      }
      // The version is already absent from the immutable release namespace.
      // A failed wipe remains quarantined, never served or adopted.
      rmSync(quarantine, { recursive: true, force: false });
      return this.inspect(id);
    });
  }

  private archiveAdapter() {
    return new StaticProjectArchive(this.root, this.firstPort, () => this.list());
  }

  backupProject(id: string, archived: boolean) {
    return this.lock(() =>
      backupStaticProject({
        root: this.root,
        firstPort: this.firstPort,
        id,
        archived,
        approved: true,
      }),
    );
  }

  retirementRevision(id: string): string {
    return this.archiveAdapter().revision(id);
  }

  listArchived() {
    return this.archiveAdapter().list();
  }

  async archive(id: string, approval: unknown) {
    return this.lock(() => this.archiveAdapter().archive(id, approval));
  }

  async restoreArchive(id: string, approval: unknown) {
    return this.lock(async () => {
      await this.archiveAdapter().restore(id, approval);
      return this.inspect(id);
    });
  }

  deletionReview(id: string, archived = false) {
    return this.archiveAdapter().deletionReview(id, archived);
  }

  private async deleteSite<T extends { deleted: string }>(id: string, job: () => Promise<T> | T) {
    return this.lock(async () => {
      const result = await job();
      if (
        this.root === path.join(os.homedir(), 'Projects', ROOT_NAME) &&
        !discardTraffic(path.join(os.homedir(), '.local/state/pockethost/traffic-v1'), id)
      )
        throw new Error('Site removed; traffic cleanup requires reconciliation');
      return result;
    });
  }

  deleteArchived(id: string, approval: unknown) {
    return this.deleteSite(id, () => this.archiveAdapter().deleteArchived(id, approval));
  }

  deleteProject(id: string, approval: unknown) {
    return this.deleteSite(id, () => this.archiveAdapter().deleteActive(id, approval));
  }

  remove(id: string, expected: unknown) {
    return this.deleteSite(id, () =>
      this.archiveAdapter().remove(id, expected, () => this.inspect(id)),
    );
  }

  async create(name: string): Promise<FleetProject> {
    return this.lock(async () => {
      const label = validateName(name);
      this.ensureRoot();
      const ids = this.ids();
      if (ids.length >= SITE_LIMIT) throw new RangeError('Site limit reached');
      let assigned: number[];
      try {
        assigned = ids.map((id) => this.record(id).port);
      } catch {
        throw new Error('Static catalog contains an unverified port reservation; reconcile first');
      }
      let port: number | null = null;
      for (let i = 0; i < SITE_PORT_COUNT; i++) {
        const candidate = this.firstPort + i;
        if (!assigned.includes(candidate) && (await portFree(candidate))) {
          port = candidate;
          break;
        }
      }
      if (port === null) throw new Error('No safe local port is free');
      const id = 'site-' + randomUUID().replaceAll('-', '');
      const folder = this.site(id);
      mkdirSync(folder, { mode: 0o700 });
      mkdirSync(path.join(folder, 'releases'), { mode: 0o700 });
      this.save(id, {
        schema: 1,
        id,
        name: label,
        owner: 'pockethost-h2',
        instance: randomUUID(),
        port,
        activeRelease: null,
        previousRelease: null,
        process: null,
        createdAt: new Date().toISOString(),
        history: [],
      });
      return this.inspect(id);
    });
  }
  async deploy(
    id: string,
    incoming: StaticReleaseInput,
    expected?: { activeRelease: string | null; state: 'running' | 'stopped' },
  ): Promise<FleetProject> {
    return this.lock(async () => {
      const item = this.record(id);
      const currentState = state(item, this.site(id));
      if (currentState === 'unknown')
        throw new Error('Process identity uncertain; deployment denied');
      if (
        expected &&
        (item.activeRelease !== expected.activeRelease || currentState !== expected.state)
      )
        throw new Error('Site changed since GitHub release review');
      const files = normalizeStaticRelease(incoming);
      const dir = this.site(id);
      const releases = path.join(dir, 'releases');
      directory(releases);
      const entries = readdirSync(releases);
      if (entries.length >= 16) throw new RangeError('Owned release storage limit reached');
      const revision = stageStaticRelease(releases, files);
      const previous = this.releaseState(item);
      const prior = item.activeRelease;
      item.activeRelease = revision;
      item.previousRelease = prior;
      item.history = [
        ...item.history.slice(-31),
        {
          at: new Date().toISOString(),
          action: 'publish' as const,
          from: prior,
          to: revision,
        },
      ];
      // The static server reads the marker for each request. If this fails,
      // the previous active release is still served; an orphan release is inert.
      this.save(id, item);
      if (currentState === 'running') await this.attestReleaseOrRevert(id, item, previous);
      return this.inspect(id);
    });
  }
  async rollback(id: string): Promise<FleetProject> {
    return this.lock(async () => {
      const item = this.record(id);
      const currentState = state(item, this.site(id));
      if (currentState === 'unknown' || !item.previousRelease)
        throw new RangeError('No safe previous owned release');
      requireRelease(this.site(id), item.previousRelease);
      const previous = this.releaseState(item);
      const next = item.previousRelease;
      const old = item.activeRelease;
      item.activeRelease = next;
      item.previousRelease = null;
      item.history = [
        ...item.history.slice(-31),
        {
          at: new Date().toISOString(),
          action: 'rollback' as const,
          from: old,
          to: next,
        },
      ];
      this.save(id, item);
      if (currentState === 'running') await this.attestReleaseOrRevert(id, item, previous);
      return this.inspect(id);
    });
  }
  private releaseState(
    item: RecordOnDisk,
  ): Pick<RecordOnDisk, 'activeRelease' | 'previousRelease' | 'history'> {
    return {
      activeRelease: item.activeRelease,
      previousRelease: item.previousRelease,
      history: item.history,
    };
  }
  /**
   * For running sites, a marker change is not considered successful until
   * loopback HTTP serves the exact active homepage from the verified child.
   * On failure restore the previous marker; never signal a foreign process.
   */
  private async attestReleaseOrRevert(
    id: string,
    item: RecordOnDisk,
    previous: Pick<RecordOnDisk, 'activeRelease' | 'previousRelease' | 'history'>,
  ): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (await this.health(id)) return;
      if (attempt < 2) await wait(150);
    }
    item.activeRelease = previous.activeRelease;
    item.previousRelease = previous.previousRelease;
    item.history = previous.history;
    this.save(id, item);
    throw new Error('Owned site release readiness unconfirmed; previous release marker restored');
  }
  async health(id: string): Promise<boolean> {
    const item = this.record(id);
    if (state(item, this.site(id)) !== 'running' || !item.activeRelease) return false;
    try {
      const expected = fileAt(requireRelease(this.site(id), item.activeRelease), 'index.html');
      const result = await fetch('http://127.0.0.1:' + item.port + '/', {
        signal: AbortSignal.timeout(2500),
        redirect: 'error',
      });
      if (
        result.status !== 200 ||
        result.headers.get('x-pockethost-instance') !== item.instance ||
        result.headers.get('x-pockethost-release') !== item.activeRelease ||
        result.headers.get('content-length') !== String(expected.length)
      )
        return false;
      const received = Buffer.from(await result.arrayBuffer());
      return received.equals(expected);
    } catch {
      return false;
    }
  }
  async start(id: string, expectedRelease?: string): Promise<FleetProject> {
    return this.lock(() => {
      if (expectedRelease !== undefined && this.record(id).activeRelease !== expectedRelease)
        throw new Error('Static release changed before Start');
      return this.startInternal(id);
    });
  }
  async recoverySettings(id: string, change?: unknown) {
    const apply = () => {
      const item = this.record(id);
      const record = readRecoveryRecord(item.recovery, 'stopped');
      if (change === undefined) return recoverySettingsView(record);
      item.recovery = updateRecoverySettings(record, change);
      this.save(id, item);
      return recoverySettingsView(item.recovery);
    };
    return change === undefined ? apply() : this.lock(apply);
  }
  async recover(id: string): Promise<boolean> {
    return this.lock(async () => {
      const item = this.record(id);
      const recovery = readRecoveryRecord(item.recovery, 'stopped');
      if (
        recovery.desired !== 'running' ||
        recovery.pending ||
        (!recovery.restoreOnBoot && !recovery.restartOnCrash) ||
        !item.activeRelease ||
        !item.process ||
        !pidAbsent(item.process.pid) ||
        !(await portFree(item.port))
      )
        return false;
      this.counts(id, item.activeRelease);
      const attempt = prepareVerifiedRecovery(recovery);
      if (!attempt) return false;
      item.recovery = attempt;
      this.save(id, item);
      await this.startInternal(id, true);
      return true;
    });
  }
  private async startInternal(id: string, automatic = false): Promise<FleetProject> {
    const item = this.record(id);
    if (!item.activeRelease) throw new RangeError('Publish the site before Start');
    const folder = this.site(id);
    if (state(item, folder) === 'running') {
      if (automatic) throw new Error('Recovery process identity changed');
      return this.inspect(id);
    }
    if (item.process && !pidAbsent(item.process.pid))
      throw new Error('Unverified process; Start denied');
    if (!(await portFree(item.port))) throw new Error('Owned port occupied by another listener');
    const logName = path.join(folder, 'activity.log');
    if (existsSync(logName)) {
      const stat = lstatSync(logName);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Unsafe owned log');
    }
    const log = openSync(logName, 'a', 0o600);
    let child;
    try {
      child = spawn(process.execPath, [SITE_SCRIPT, String(item.port), item.instance, item.id], {
        cwd: folder,
        detached: true,
        shell: false,
        env: { PATH: process.env.PATH ?? '', HOME: os.homedir() },
        stdio: ['ignore', log, log],
      });
    } finally {
      closeSync(log);
    }
    child.on('error', () => undefined);
    if (!child.pid) throw new Error('Owned site launch failed');
    let found: string | null = null;
    for (let i = 0; i < 30; i++) {
      found = ticks(child.pid);
      if (found) break;
      await wait(35);
    }
    if (!found) throw new Error('Unverified owned site spawn; manual recovery required');
    item.process = { pid: child.pid, ticks: found, startedAt: new Date().toISOString() };
    this.save(id, item);
    child.unref();
    for (let i = 0; i < 35; i++) {
      if (!owned(item, folder)) break;
      if (await this.health(id)) {
        const recovery = readRecoveryRecord(item.recovery, 'stopped');
        item.recovery = automatic
          ? recordRecoveredRunning(recovery)
          : recordVerifiedRunning(recovery);
        this.save(id, item);
        return this.inspect(id);
      }
      await wait(120);
    }
    try {
      await this.stopInternal(id, !automatic);
    } catch {
      /* Retain marker for investigation. */
    }
    throw new Error('Owned site readiness failed');
  }
  async stop(id: string): Promise<FleetProject> {
    return this.lock(() => this.stopInternal(id));
  }
  private async stopInternal(id: string, manual = true): Promise<FleetProject> {
    const item = this.record(id);
    const recovery = readRecoveryRecord(item.recovery, 'stopped');
    if (manual) {
      item.recovery = recordStopIntent(recovery, recovery.revision);
      this.save(id, item);
    }
    if (!item.process) {
      if (item.recovery?.pending) throw new Error('Pending recovery lacks process proof');
      return this.inspect(id);
    }
    const folder = this.site(id);
    if (pidAbsent(item.process.pid)) {
      if (!(await portFree(item.port))) throw new Error('Owned port still occupied: manual review');
      this.finishStop(id, item);
      return this.inspect(id);
    }
    if (!owned(item, folder)) throw new Error('Unverified process: signal denied');
    process.kill(item.process.pid, 'SIGTERM');
    for (let i = 0; i < 45; i++) {
      if (pidAbsent(item.process.pid) && (await portFree(item.port))) {
        this.finishStop(id, item);
        return this.inspect(id);
      }
      await wait(100);
    }
    throw new Error('Graceful stop not verified; no forced kill');
  }
  private finishStop(id: string, item: RecordOnDisk): void {
    if (item.recovery?.pending)
      item.recovery = finishRecoveryAttempt(item.recovery, item.recovery.revision, 'stopped');
    item.process = null;
    this.save(id, item);
  }
  async restart(id: string): Promise<FleetProject> {
    return this.lock(async () => {
      if (this.inspect(id).state !== 'running')
        throw new RangeError('Only a verified running site can restart');
      await this.stopInternal(id);
      return this.startInternal(id);
    });
  }
  logs(id: string): string[] {
    this.record(id);
    return readStaticSiteLogs(this.site(id));
  }
}
