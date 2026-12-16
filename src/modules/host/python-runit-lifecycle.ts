import { lstatSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { TermuxServiceAdmin } from './termux-service-admin.ts';
import {
  PythonRunitUnit,
  readPythonUnitLaunch,
  PYTHON_SWITCH_INTENT,
} from './python-runit-unit.ts';
import {
  resolvePythonReleaseLaunch,
  type PythonReleaseLaunchSpec,
} from './python-release-launcher.ts';
import { absent, atomic, privateText } from './node-runit-storage.ts';
import { digest, pollOwnedNode, portFree, readUnitStatusAsync } from './node-runit-probes.ts';
import { acquireStandaloneLifecycleLock } from './termux-file-attestation.ts';
import { probeOwnedWorkerHttp } from './worker-loopback-readiness.ts';
import { admitOwnedStart } from './managed-process-supervisor.ts';
import { readPythonProcessMetrics } from './python-process-metrics.ts';
import { safeStopEvidence, processGroupAbsent } from './managed-process-guards.ts';
import {
  finishRecoveryAttempt,
  readRecoveryRecord,
  recoverySettingsView,
  updateRecoverySettings,
  recordStopIntent,
  type RecoveryRecord,
} from '../../shared/hosting-recovery-record.ts';
import {
  prepareVerifiedRecovery,
  recordRecoveredRunning,
  recordVerifiedRunning,
} from './hosting-recovery-boot.ts';

const STATE = 'python-lifecycle.json';
const ENTRY = path.join(import.meta.dirname, 'python-runit-entry.ts');

export interface PythonSessionProof {
  launcher: number;
  launcherTicks: string;
  pid: number;
  startTicks: string;
}

type State = {
  digest: string;
  phase: 'starting' | 'running' | 'stopping' | 'stopped';
  proof: PythonSessionProof | null;
  recovery?: RecoveryRecord;
};

function proc(pid: number) {
  try {
    const dir = '/proc/' + pid;
    if (lstatSync(dir).uid !== process.getuid?.()) return null;
    const raw = readFileSync(dir + '/stat', 'utf8');
    const fields = raw
      .slice(raw.lastIndexOf(')') + 2)
      .trim()
      .split(/\s+/);
    if (!/^\d+$/.test(fields[19] ?? '')) return null;
    return {
      parent: Number(fields[1]),
      group: Number(fields[2]),
      session: Number(fields[3]),
      ticks: fields[19]!,
    };
  } catch {
    return null;
  }
}

function validPid(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 1;
}

function validProof(value: unknown): value is PythonSessionProof {
  if (!value || typeof value !== 'object') return false;
  const p = value as PythonSessionProof;
  return (
    validPid(p.launcher) &&
    validPid(p.pid) &&
    p.pid !== p.launcher &&
    typeof p.launcherTicks === 'string' &&
    /^\d+$/.test(p.launcherTicks) &&
    typeof p.startTicks === 'string' &&
    /^\d+$/.test(p.startTicks)
  );
}

function same(a: PythonSessionProof, b: PythonSessionProof | null): boolean {
  return (
    b !== null &&
    a.launcher === b.launcher &&
    a.launcherTicks === b.launcherTicks &&
    a.pid === b.pid &&
    a.startTicks === b.startTicks
  );
}

function groupAbsent(pid: number): boolean {
  return processGroupAbsent(pid, (group) => {
    try {
      process.kill(-group, 0);
      return 'present';
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === 'ESRCH' ? 'absent' : 'unknown';
    }
  });
}

export function observePythonSession(
  status: string | null,
  marker: string,
  config: string,
  digest: string,
): PythonSessionProof | null {
  try {
    const launcher = Number(/^run: .*?\(pid (\d+)\)/.exec(status ?? '')?.[1]);
    if (!validPid(launcher)) return null;
    const leader = proc(launcher);
    if (!leader) return null;
    const argv = readFileSync('/proc/' + launcher + '/cmdline', 'utf8').split('\0');
    if (
      argv[0] !== '/data/data/com.termux/files/usr/bin/node' ||
      argv[1] !== ENTRY ||
      argv[2] !== config ||
      argv[3] !== digest
    )
      return null;
    const records = privateText(marker, 2048)
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    const child = records[1];
    if (
      records.length !== 2 ||
      records[0]?.state !== 'starting' ||
      child?.state !== 'running' ||
      !validPid(child.pid) ||
      typeof child.startTicks !== 'string'
    )
      return null;
    const observed = proc(child.pid);
    if (
      !observed ||
      observed.parent !== launcher ||
      observed.group !== child.pid ||
      observed.session !== child.pid ||
      observed.ticks !== child.startTicks ||
      proc(launcher)?.ticks !== leader.ticks
    )
      return null;
    return {
      launcher,
      launcherTicks: leader.ticks,
      pid: child.pid,
      startTicks: observed.ticks,
    };
  } catch {
    return null;
  }
}

async function readiness(id: string, proof: PythonSessionProof, port: number, urlPath: string) {
  // Probe only same-UID members of the attested foreground session.
  // The existing worker probe attests the exact socket before and after HTTP.
  try {
    const members = readdirSync('/proc')
      .filter((name) => /^\d+$/.test(name))
      .map(Number);
    const owned = members.filter((pid) => {
      const current = proc(pid);
      return current?.group === proof.pid && current.session === proof.pid;
    });
    if (owned.length > 128 || proc(proof.pid)?.ticks !== proof.startTicks) return false;
    for (const pid of owned) {
      const before = proc(pid);
      if (!before || before.group !== proof.pid || before.session !== proof.pid) continue;
      const result = await probeOwnedWorkerHttp(id, pid, port, urlPath);
      const after = proc(pid);
      if (
        after?.ticks === before.ticks &&
        after.group === proof.pid &&
        after.session === proof.pid &&
        proc(proof.pid)?.ticks === proof.startTicks &&
        result.status === 'ready'
      )
        return true;
    }
  } catch {
    return false;
  }
  return false;
}

function pidAbsent(pid: number): boolean {
  if (!validPid(pid)) return false;
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ESRCH';
  }
}

export interface PythonLifecycleEffects {
  status: typeof readUnitStatusAsync;
  observe: typeof observePythonSession;
  portFree: typeof portFree;
  groupAbsent: (pid: number) => boolean;
  pidAbsent?: (pid: number) => boolean;
  readiness: typeof readiness;
  metrics?: typeof readPythonProcessMetrics;
}

const defaults: PythonLifecycleEffects = {
  status: readUnitStatusAsync,
  observe: observePythonSession,
  portFree,
  groupAbsent,
  readiness,
  metrics: readPythonProcessMetrics,
};

/** Lifecycle for an already provisioned, project-owned unit. The owning
 * project must serialize candidate/release and cross-project port reservation.
 * No PID signals or restart supervisor are added here.
 */
export class PythonRunitLifecycle {
  private readonly root: string;
  private readonly units: PythonRunitUnit;
  private readonly admin: TermuxServiceAdmin;
  private readonly effects: PythonLifecycleEffects;

  constructor(
    root: string,
    units: PythonRunitUnit,
    admin: TermuxServiceAdmin,
    effects: PythonLifecycleEffects = defaults,
  ) {
    this.root = root;
    this.units = units;
    this.admin = admin;
    this.effects = effects;
  }

  private context(id: string) {
    const record = this.units.verify(id);
    const folder = path.join(this.root, record.name);
    const config = path.join(folder, 'python-launch.json');
    const { spec, marker } = readPythonUnitLaunch(config, record.configDigest);
    return { folder, config, spec, marker, digest: record.configDigest };
  }

  private read(ctx: ReturnType<PythonRunitLifecycle['context']>): State {
    const file = path.join(ctx.folder, STATE);
    if (absent(file)) return { digest: ctx.digest, phase: 'stopped', proof: null };
    const state = JSON.parse(privateText(file, 4096)) as State;
    if (
      state.digest !== ctx.digest ||
      !['starting', 'running', 'stopping', 'stopped'].includes(state.phase) ||
      (state.proof !== null && !validProof(state.proof)) ||
      (state.phase === 'stopped' && state.proof !== null) ||
      (['running', 'stopping'].includes(state.phase) && !state.proof)
    )
      throw new Error('Unverified Python lifecycle record');
    if (state.recovery !== undefined) readRecoveryRecord(state.recovery, 'stopped');
    return state;
  }

  private write(ctx: ReturnType<PythonRunitLifecycle['context']>, state: State): void {
    atomic(ctx.folder, STATE, JSON.stringify(state) + '\n');
  }

  private async observe(ctx: ReturnType<PythonRunitLifecycle['context']>, deadline: number) {
    const status = await this.effects.status(ctx.folder, deadline);
    return this.effects.observe(status, ctx.marker, ctx.config, ctx.digest);
  }

  private async locked<T>(id: string, operation: () => Promise<T>): Promise<T> {
    const ctx = this.context(id);
    const release = acquireStandaloneLifecycleLock(path.join(ctx.folder, STATE));
    try {
      return await operation();
    } finally {
      release();
    }
  }

  async start(id: string, approved: boolean, verifyCandidate: () => void): Promise<void> {
    return this.locked(id, () => this.startLocked(id, approved, verifyCandidate));
  }

  /** Explicit manual recovery of a previously verified session after process loss. */
  async recoverAndStart(id: string, approved: boolean, verifyCandidate: () => void) {
    return this.recoverLocked(id, approved, verifyCandidate, false);
  }

  async recoverySettings(id: string, change?: unknown) {
    const apply = async () => {
      const ctx = this.context(id);
      const state = this.read(ctx);
      const record = readRecoveryRecord(state.recovery, 'stopped');
      if (change === undefined) return recoverySettingsView(record);
      state.recovery = updateRecoverySettings(record, change);
      this.write(ctx, state);
      return recoverySettingsView(state.recovery);
    };
    return change === undefined ? apply() : this.locked(id, apply);
  }

  async recover(id: string, verifyCandidate: () => void): Promise<boolean> {
    return this.recoverLocked(id, true, verifyCandidate, true);
  }

  private async recoverLocked(
    id: string,
    approved: boolean,
    verifyCandidate: () => void,
    automatic: boolean,
  ): Promise<boolean> {
    return this.locked(id, async () => {
      const ctx = this.context(id);
      const state = this.read(ctx);
      const proof = state.proof;
      const recovery = readRecoveryRecord(state.recovery, 'stopped');
      if (
        automatic &&
        (state.phase !== 'running' ||
          !proof ||
          recovery.desired !== 'running' ||
          recovery.pending ||
          (!recovery.restoreOnBoot && !recovery.restartOnCrash) ||
          !(await this.effects.status(ctx.folder, performance.now() + 2000))?.startsWith('down:'))
      )
        return false;
      if (approved !== true || state.phase !== 'running' || !proof)
        throw new Error('Python recovery requires a previously verified running session');
      const marker = absent(ctx.marker) ? null : privateText(ctx.marker, 2048);
      if (marker !== null) {
        const records = marker
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line));
        if (
          records.length !== 2 ||
          records[0]?.state !== 'starting' ||
          records[1]?.state !== 'running' ||
          records[1]?.pid !== proof.pid ||
          records[1]?.startTicks !== proof.startTicks
        )
          throw new Error('Python recovery marker identity unverified');
      }
      const gone = this.effects.pidAbsent ?? pidAbsent;
      const verifiedDown = async () =>
        (await this.effects.status(ctx.folder, performance.now() + 2000))?.startsWith('down:') ===
          true &&
        (await this.effects.portFree(ctx.spec.port)) &&
        gone(proof.launcher) &&
        gone(proof.pid) &&
        this.effects.groupAbsent(proof.pid);
      if (!(await verifiedDown())) throw new Error('Python recovery stop evidence unverified');
      verifyCandidate();
      if (
        this.context(id).digest !== ctx.digest ||
        !same(proof, this.read(ctx).proof) ||
        !(await verifiedDown()) ||
        (absent(ctx.marker) ? null : privateText(ctx.marker, 2048)) !== marker
      )
        throw new Error('Python recovery identity changed');
      if (automatic) {
        const attempt = prepareVerifiedRecovery(recovery);
        if (!attempt) return false;
        state.recovery = attempt;
        this.write(ctx, state);
      }
      // Only remove this exact stale session after full stop evidence under the unit lock.
      if (marker !== null) unlinkSync(ctx.marker);
      this.write(ctx, { ...state, phase: 'stopped', proof: null });
      await this.startLocked(id, true, verifyCandidate, automatic);
      return true;
    });
  }

  private async startLocked(
    id: string,
    approved: boolean,
    verifyCandidate: () => void,
    automatic = false,
  ) {
    const ctx = this.context(id);
    const state = this.read(ctx);
    const status = await this.effects.status(ctx.folder, performance.now() + 2000);
    await admitOwnedStart({
      approved: () => approved === true,
      noUnresolvedMarker: () =>
        state.phase === 'stopped' && absent(ctx.marker) && status?.startsWith('down:') === true,
      portFree: () => this.effects.portFree(ctx.spec.port),
    });
    verifyCandidate();
    this.units.verify(id);
    state.phase = 'starting';
    this.write(ctx, state);
    const command = await this.admin.apply('once', id);
    if (command.result?.exit !== 0) throw new Error('Python start refused');
    const proof = await pollOwnedNode(
      async (deadline) => {
        this.units.verify(id);
        const observed = await this.observe(ctx, deadline);
        if (!observed) return null;
        if (state.proof && !same(state.proof, observed))
          throw new Error('Python session changed during start');
        if (!state.proof) {
          state.proof = observed;
          this.write(ctx, state);
        }
        const ready = await this.effects.readiness(
          id,
          observed,
          ctx.spec.port,
          ctx.spec.http.readinessPath,
        );
        return ready && same(observed, await this.observe(ctx, deadline)) ? observed : null;
      },
      360,
      90000,
    );
    if (!proof) throw new Error('Python readiness unverified; start intent retained');
    state.phase = 'running';
    state.proof = proof;
    const recovery = readRecoveryRecord(state.recovery, 'stopped');
    state.recovery = automatic ? recordRecoveredRunning(recovery) : recordVerifiedRunning(recovery);
    this.write(ctx, state);
  }

  async stop(id: string, approved: boolean): Promise<void> {
    return this.locked(id, async () => {
      if (approved !== true) throw new Error('Python stop is not approved');
      const ctx = this.context(id);
      const state = this.read(ctx);
      const proof = state.proof;
      if (state.phase === 'starting' && proof && absent(ctx.marker)) {
        const gone = this.effects.pidAbsent ?? pidAbsent;
        const down = async () =>
          (await this.effects.status(ctx.folder, performance.now() + 2000))?.startsWith('down:') ===
            true &&
          (await this.effects.portFree(ctx.spec.port)) &&
          gone(proof.launcher) &&
          gone(proof.pid) &&
          this.effects.groupAbsent(proof.pid) &&
          absent(ctx.marker);
        if (await down()) {
          if (this.context(id).digest !== ctx.digest || !(await down()))
            throw new Error('Python failed start evidence changed');
          const recovery = readRecoveryRecord(state.recovery, 'stopped');
          this.write(ctx, {
            ...state,
            phase: 'stopped',
            proof: null,
            recovery: recordStopIntent(recovery, recovery.revision),
          });
          return;
        }
      }
      await this.stopLocked(id, approved);
    });
  }

  private async stopLocked(id: string, approved: boolean): Promise<void> {
    if (approved !== true) throw new Error('Python stop is not approved');
    const ctx = this.context(id);
    const state = this.read(ctx);
    const proof = state.proof;
    const recovery = readRecoveryRecord(state.recovery, 'running');
    state.recovery = recordStopIntent(recovery, recovery.revision);
    this.write(ctx, state);
    if (
      !proof ||
      !['starting', 'running'].includes(state.phase) ||
      !same(proof, await this.observe(ctx, performance.now() + 2000))
    )
      throw new Error('Python session identity unverified; stop refused');
    this.units.verify(id);
    state.phase = 'stopping';
    this.write(ctx, state);
    const result = await this.admin.apply('stop', id);
    if (result.result?.exit !== 0) throw new Error('Python stop refused');
    const stopped = await pollOwnedNode(
      async (deadline) => {
        this.units.verify(id);
        const status = await this.effects.status(ctx.folder, deadline);
        return safeStopEvidence({
          leaderExited: status?.startsWith('down:') === true && absent(ctx.marker),
          descendantsExited: this.effects.groupAbsent(proof.pid),
          portReleased: await this.effects.portFree(ctx.spec.port),
        })
          ? true
          : null;
      },
      100,
      25000,
    );
    if (!stopped) throw new Error('Python stop unverified; stop intent retained');
    if (state.recovery.pending)
      state.recovery = finishRecoveryAttempt(state.recovery, state.recovery.revision, 'stopped');
    this.write(ctx, { ...state, phase: 'stopped', proof: null });
  }

  async restart(id: string, approved: boolean, verifyCandidate: () => void): Promise<void> {
    return this.locked(id, async () => {
      if (approved !== true) throw new Error('Python restart is not approved');
      verifyCandidate();
      await this.stopLocked(id, approved);
      await this.startLocked(id, approved, verifyCandidate);
    });
  }

  /** Select a prepared release without starting it. The project adapter owns
   * prior-good selection, database compatibility and cross-project reservations.
   * A crash leaves a durable intent blocking both launch and lifecycle actions.
   */
  async switchStoppedRelease(
    id: string,
    approved: boolean,
    expectedDigest: string,
    next: PythonReleaseLaunchSpec,
    verifyCandidate: () => void,
  ): Promise<string> {
    return this.locked(id, async () => {
      const ctx = this.context(id);
      const state = this.read(ctx);
      if (
        approved !== true ||
        ctx.digest !== expectedDigest ||
        state.phase !== 'stopped' ||
        !absent(ctx.marker) ||
        next.phase !== 'start' ||
        next.port !== ctx.spec.port ||
        next.dataRoot !== ctx.spec.dataRoot ||
        JSON.stringify(next.data) !== JSON.stringify(ctx.spec.data)
      )
        throw new Error(
          'Python release switch requires verified stopped ownership and unchanged data/port',
        );
      const raw = JSON.stringify(next) + '\n';
      const nextDigest = digest(raw);
      if (nextDigest === ctx.digest) throw new Error('Python release already selected');
      if (Buffer.byteLength(raw) > 256 * 1024) throw new Error('Python launch spec too large');
      verifyCandidate();
      resolvePythonReleaseLaunch(next);
      if (
        !(await this.effects.status(ctx.folder, performance.now() + 2000))?.startsWith('down:') ||
        !(await this.effects.portFree(ctx.spec.port))
      )
        throw new Error('Python release switch requires stopped runit and free port');
      if (this.units.verify(id).configDigest !== ctx.digest || !absent(ctx.marker))
        throw new Error('Python release identity changed');
      const intent = path.join(ctx.folder, PYTHON_SWITCH_INTENT);
      writeFileSync(intent, JSON.stringify({ previous: ctx.digest, next: nextDigest }) + '\n', {
        flag: 'wx',
        mode: 0o600,
        flush: true,
      });
      const selected = this.units.replaceStopped(id, ctx.digest, next);
      if (selected.configDigest !== nextDigest)
        throw new Error('Python release replacement readback failed');
      this.write(ctx, { ...state, digest: nextDigest, phase: 'stopped', proof: null });
      if (
        !(await this.effects.status(ctx.folder, performance.now() + 2000))?.startsWith('down:') ||
        !(await this.effects.portFree(ctx.spec.port)) ||
        !absent(ctx.marker)
      )
        throw new Error('Python release switch incomplete; intent retained');
      if (this.units.verify(id).configDigest !== nextDigest)
        throw new Error('Python release replacement changed');
      unlinkSync(intent);
      return nextDigest;
    });
  }

  /** Recheck readiness of the exact selected session without lifecycle effects. */
  async ready(id: string, expectedDigest: string, expectedPort: number): Promise<boolean> {
    try {
      const ctx = this.context(id);
      const state = this.read(ctx);
      const proof = state.proof;
      if (
        ctx.digest !== expectedDigest ||
        ctx.spec.port !== expectedPort ||
        state.phase !== 'running' ||
        !proof ||
        !same(proof, await this.observe(ctx, performance.now() + 2000))
      )
        return false;
      if (!(await this.effects.readiness(id, proof, expectedPort, ctx.spec.http.readinessPath)))
        return false;
      const after = this.context(id);
      const observed = this.read(after);
      return (
        after.digest === expectedDigest &&
        after.spec.port === expectedPort &&
        observed.phase === 'running' &&
        same(proof, observed.proof) &&
        same(proof, await this.observe(after, performance.now() + 2000))
      );
    } catch {
      return false;
    }
  }

  async status(id: string): Promise<'stopped' | 'running' | 'unknown'> {
    return (await this.observeStatus(id)).state;
  }

  async observeStatus(
    id: string,
    expectedDigest?: string,
  ): Promise<{
    state: 'stopped' | 'running' | 'unknown';
    metrics: ReturnType<typeof readPythonProcessMetrics>;
  }> {
    const unknown = { state: 'unknown' as const, metrics: null };
    try {
      const ctx = this.context(id);
      if (expectedDigest !== undefined && expectedDigest !== ctx.digest) return unknown;
      const state = this.read(ctx);
      const deadline = performance.now() + 2000;
      if (state.phase === 'stopped') {
        return absent(ctx.marker) &&
          (await this.effects.status(ctx.folder, deadline))?.startsWith('down:') &&
          (await this.effects.portFree(ctx.spec.port))
          ? { state: 'stopped', metrics: null }
          : unknown;
      }
      const proof = state.proof;
      if (state.phase !== 'running' || !proof || !same(proof, await this.observe(ctx, deadline)))
        return unknown;
      if (expectedDigest === undefined) return { state: 'running', metrics: null };
      const metrics = this.effects.metrics?.(proof) ?? null;
      const after = this.read(ctx);
      if (
        this.context(id).digest !== ctx.digest ||
        after.phase !== 'running' ||
        !same(proof, after.proof)
      )
        return unknown;
      return {
        state: 'running',
        metrics:
          metrics && metrics.pid === proof.pid && metrics.startTicks === proof.startTicks
            ? metrics
            : null,
      };
    } catch {
      return unknown;
    }
  }
}
