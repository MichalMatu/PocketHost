import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  openSync,
  closeSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readNodeCatalogRuntimeFacts } from './node-catalog-runtime-facts.ts';
import { retireNodeProject } from './node-project-retirement.ts';
import { resolveNodeRuntimeEnvironment } from './node-runtime-environment.ts';
import { NodeProjectHost } from './node-project-host.ts';
import { NodeDependencyPreparer } from './node-dependency-preparer.ts';
import { NodeBuildPreparer } from './node-build-preparer.ts';
import { TermuxServiceAdmin } from './termux-service-admin.ts';
import {
  SAFE_NPM_CI_COMMAND,
  SAFE_NPM_BUILD_CI_COMMAND,
  type NodeDependencyPlan,
} from '../../shared/node-dependency-plan.ts';
import { evaluateHealthPolicy, type HealthDecision } from '../../shared/hosting-health-policy.ts';
import {
  finishRecoveryAttempt,
  readRecoveryRecord,
  recoverySettingsView,
  updateRecoverySettings,
  recordStopIntent,
} from '../../shared/hosting-recovery-record.ts';
import {
  prepareVerifiedRecovery,
  recordRecoveredRunning,
  recordVerifiedRunning,
} from './hosting-recovery-boot.ts';
import {
  checkNodeReleaseSyntax,
  nodeToolVersions,
  nodeToolchain,
  readNodeToolVersions,
} from './node-runit-tools.ts';
import {
  nodeHostingUnitName as unitName,
  projectNodeHostingDeclarations,
} from '../../shared/node-hosting-projection.ts';
import { createHostingRegistries } from '../../shared/hosting-registry.ts';

import {
  PREFIX,
  RELEASE,
  UNIT_MARKER,
  RUNTIME_MARKER,
  MAX_HISTORY,
  stored,
  type ProcessProof,
  type RuntimeRecord,
  type UnitRecord,
} from './node-runit-records.ts';
import { checkedDirectory, privateText, absent, atomic } from './node-runit-storage.ts';
import {
  digest,
  nodeLogRun,
  runScript,
  observedTicks,
  nodePidAbsent,
  nodeResumeAllowed,
  readOwnedNodeMetrics,
  readUnitStatusAsync,
  pollOwnedNode,
  pause,
  portFree,
  selectUnreservedNodePort,
  probeOwnedNodeReadiness,
  observeOwnedNodeReadiness,
  readBoundedNodePreview,
} from './node-runit-probes.ts';
export {
  runScript,
  selectUnreservedNodePort,
  probeOwnedNodeReadiness,
  readBoundedNodePreview,
} from './node-runit-probes.ts';

/**
 * M3 Node releases use the EXISTING Termux runit and registered service API.
 * A 'once' start cannot override a manual down marker or enable boot autostart.
 * Never touch a discovered service, even if its name looks like PocketHost.
 */
export class NodeRunitHost {
  private readonly projectRoot: string;
  private readonly serviceRoot: string;
  private readonly logRoot: string;
  private readonly projects: NodeProjectHost;
  private readonly admin: TermuxServiceAdmin;
  constructor(
    projectRoot = path.join(os.homedir(), 'PocketHost-NodeProjects'),
    serviceRoot = path.join(PREFIX, 'var', 'service'),
    logRoot = path.join(PREFIX, 'var', 'log', 'sv'),
  ) {
    this.projectRoot = projectRoot;
    this.serviceRoot = serviceRoot;
    this.logRoot = logRoot;
    this.projects = new NodeProjectHost(projectRoot);
    this.admin = new TermuxServiceAdmin(serviceRoot);
  }
  private context(id: string): { folder: string; unit: string; service: string } {
    this.projects.inspect(id);
    const folder = path.join(this.projectRoot, id);
    if (!absent(path.join(this.projectRoot + '-retired', id, 'restore-intent.json')))
      throw new Error('Node archive restore requires reconciliation');
    return { folder, unit: unitName(id), service: path.join(this.serviceRoot, unitName(id)) };
  }
  private record(id: string): RuntimeRecord | null {
    const { folder, service } = this.context(id);
    const marker = path.join(folder, RUNTIME_MARKER);
    if (absent(marker)) {
      if (!absent(service)) throw new Error('Unregistered runit unit collision');
      return null;
    }
    const data = stored(privateText(marker), id);
    this.verifyUnit(id, data);
    return data;
  }
  private verifyUnit(id: string, record: RuntimeRecord): void {
    const { service, unit } = this.context(id);
    checkedDirectory(this.serviceRoot);
    checkedDirectory(service);
    const marker: unknown = JSON.parse(privateText(path.join(service, UNIT_MARKER)));
    if (!marker || typeof marker !== 'object' || Array.isArray(marker))
      throw new Error('Invalid unit provenance');
    const m = marker as UnitRecord;
    if (
      m.schema !== 1 ||
      m.owner !== 'pockethost-node-runit' ||
      m.projectId !== id ||
      m.unit !== unit ||
      m.port !== record.port ||
      !/^[a-f0-9]{64}$/.test(m.runDigest) ||
      m.readinessNonce !== record.readinessNonce ||
      digest(privateText(path.join(service, 'run'))) !== m.runDigest
    )
      throw new Error('Node runit service identity changed');
    const down = path.join(service, 'down');
    if (absent(down)) throw new Error('Owned Node unit must remain manually disabled');
    privateText(down, 64);
    checkedDirectory(path.join(service, 'log'));
    checkedDirectory(this.logRoot);
    checkedDirectory(path.join(this.logRoot, unit));
    const logSource = privateText(path.join(service, 'log', 'run'));
    if (
      !/^[a-f0-9]{64}$/.test(m.logDigest) ||
      m.logDigest !== digest(nodeLogRun(path.join(this.logRoot, unit))) ||
      digest(logSource) !== m.logDigest
    )
      throw new Error('Owned Node log supervisor identity changed');
    if (!this.admin.isRegistered(unit))
      throw new Error('Node unit is not in verified runit registry');
  }
  private unitState(id: string, deadline = Infinity): 'running' | 'down' | 'unknown' {
    const { service } = this.context(id);
    const timeout = Math.floor(Math.min(1500, deadline - performance.now()));
    if (timeout <= 0) return 'unknown';
    const result = spawnSync(PREFIX + '/bin/sv', ['status', service], {
      shell: false,
      encoding: 'utf8',
      timeout,
      maxBuffer: 2048,
    });
    if (result.error || result.status !== 0) return 'unknown';
    if (result.stdout.startsWith('down:')) return 'down';
    if (result.stdout.startsWith('run:')) return 'running';
    return 'unknown';
  }
  private observe(
    id: string,
    release: string,
    deadline = Infinity,
    onUptime?: (seconds: number | null) => void,
  ): ProcessProof | 'down' | 'unknown' {
    const { service } = this.context(id);
    const running = this.unitState(id, deadline);
    if (running !== 'running') return running === 'down' ? 'down' : 'unknown';
    const timeout = Math.floor(Math.min(1500, deadline - performance.now()));
    if (timeout <= 0) return 'unknown';
    const result = spawnSync(PREFIX + '/bin/sv', ['status', service], {
      shell: false,
      encoding: 'utf8',
      timeout,
      maxBuffer: 2048,
    });
    if (result.error || result.status !== 0) return 'unknown';
    return this.proofFromStatus(id, release, result.stdout, onUptime);
  }
  private async observeAsync(
    id: string,
    release: string,
    deadline: number,
  ): Promise<ProcessProof | 'down' | 'unknown'> {
    const { service } = this.context(id);
    const running = await readUnitStatusAsync(service, deadline);
    if (!running?.startsWith('run:')) return running?.startsWith('down:') ? 'down' : 'unknown';
    const status = await readUnitStatusAsync(service, deadline);
    if (status === null) return 'unknown';
    return this.proofFromStatus(id, release, status);
  }
  private proofFromStatus(
    id: string,
    release: string,
    stdout: string,
    onUptime?: (seconds: number | null) => void,
  ): ProcessProof | 'down' | 'unknown' {
    if (stdout.startsWith('down:')) return 'down';
    if (!stdout.startsWith('run:')) return 'unknown';
    const match = /\(pid (\d+)\)/.exec(stdout);
    if (!match) return 'unknown';
    const pid = Number(match[1]);
    const ticks = observedTicks(pid);
    if (!ticks) return 'unknown';
    try {
      const releaseFolder = this.projects.release(id, release).folder;
      const argv = readFileSync('/proc/' + pid + '/cmdline', 'utf8').split('\0');
      if (
        statSync('/proc/' + pid).uid !== process.getuid?.() ||
        readlinkSync('/proc/' + pid + '/cwd') !== releaseFolder ||
        !argv.includes(path.join(releaseFolder, 'server.mjs')) ||
        !argv.includes(PREFIX + '/bin/node')
      )
        return 'unknown';
    } catch {
      return 'unknown';
    }
    const age = /\(pid \d+\) (\d+)s/.exec(stdout);
    const seconds = age ? Number(age[1]) : null;
    onUptime?.(seconds !== null && Number.isSafeInteger(seconds) ? seconds : null);
    return { pid, ticks };
  }
  private writeState(id: string, state: RuntimeRecord): void {
    const { folder } = this.context(id);
    atomic(folder, RUNTIME_MARKER, JSON.stringify(state) + '\n');
  }
  private recoveryIntent(state: RuntimeRecord, desired: RuntimeRecord['desired']): void {
    const recovery = readRecoveryRecord(state.recovery, state.desired);
    state.recovery =
      desired === 'running'
        ? recordVerifiedRunning(recovery)
        : recordStopIntent(recovery, recovery.revision);
  }
  private script(id: string, release: string, port: number, nonce: string): void {
    const { service } = this.context(id);
    // Only the trusted creator may replace the registry-bound script.
    const runFile = path.join(service, 'run');
    const previousRun = absent(runFile) ? null : privateText(runFile);
    const { folder, source: verified } = this.projects.release(id, release);
    const source = runScript(
      folder,
      port,
      nonce,
      resolveNodeRuntimeEnvironment(this.projectRoot, id, verified.manifest),
    );
    const logSource = nodeLogRun(path.join(this.logRoot, unitName(id)));
    if (privateText(path.join(service, 'log', 'run')) !== logSource)
      throw new Error('Owned Node log run script differs from fixed specification');
    atomic(service, 'run', source, 0o700);
    atomic(
      service,
      UNIT_MARKER,
      JSON.stringify({
        schema: 1,
        owner: 'pockethost-node-runit',
        projectId: id,
        unit: unitName(id),
        port,
        runDigest: digest(source),
        logDigest: digest(logSource),
        readinessNonce: nonce,
      }) + '\n',
    );
    if (previousRun !== null) {
      this.admin.refreshProvisioned(unitName(id), {
        target: service,
        previousRunSha256: digest(previousRun),
        runSha256: digest(source),
      });
    }
  }
  private history(
    state: RuntimeRecord,
    action: RuntimeRecord['history'][number]['action'],
    release: string,
  ): void {
    state.history.push({ at: new Date().toISOString(), action, release });
    if (state.history.length > MAX_HISTORY) state.history.shift();
  }
  toolVersions(): ReturnType<typeof nodeToolVersions> {
    return nodeToolVersions();
  }
  private pendingToolVersions: Promise<ReturnType<NodeRunitHost['toolVersions']>> | null = null;

  /** Coalesce overlapping informational reads, never cache a completed probe. */
  readToolVersions(): Promise<ReturnType<NodeRunitHost['toolVersions']>> {
    if (this.pendingToolVersions) return this.pendingToolVersions;
    this.pendingToolVersions = readNodeToolVersions().finally(() => {
      this.pendingToolVersions = null;
    });
    return this.pendingToolVersions;
  }

  private toolchain(plan: NodeDependencyPlan, versions = this.toolVersions()) {
    return nodeToolchain(plan, versions);
  }
  /** Re-attest all installed bytes before any owned release activation. */
  private packagesReady(id: string, release: string, plan: NodeDependencyPlan): boolean {
    if (plan.dependencyCount === 0) return true;
    try {
      new NodeDependencyPreparer(this.projects, this.projectRoot, () => true).verifyPrepared(
        id,
        release,
      );
      return true;
    } catch {
      return false;
    }
  }
  private dependenciesReady(id: string, release: string, plan: NodeDependencyPlan): boolean {
    if (!this.packagesReady(id, release, plan)) return false;
    if (plan.commands.build === null) return true;
    try {
      new NodeBuildPreparer(this.projects, this.projectRoot, () => true).verifyBuilt(id, release);
      return true;
    } catch {
      return false;
    }
  }
  /** Read-only HTTP plan: allow other requests to progress during version probes.
   * Re-inspect candidate and ownership after the await. Mutations use preview
   * and the existing synchronous fresh toolchain checks.
   */
  async previewForRead(id: string): Promise<ReturnType<NodeRunitHost['preview']>> {
    if (!this.projects.inspect(id).candidateRelease) return this.preview(id);
    return this.preview(id, await this.readToolVersions());
  }

  preview(
    id: string,
    versions?: ReturnType<NodeRunitHost['toolVersions']>,
  ): {
    release: string | null;
    port: number | null;
    missingTools: string[];
    nodeVersion: string | null;
    npmVersion: string | null;
    conflicts: string[];
    dependencyCount: number | null;
    allowed: boolean;
    dependencyIssues: string[];
    reason: string;
  } {
    const project = this.projects.inspect(id);
    const state = this.record(id);
    const release = project.candidateRelease;
    if (!release)
      return {
        release: null,
        port: state?.port ?? null,
        missingTools: [],
        conflicts: [],
        dependencyIssues: [],
        nodeVersion: null,
        npmVersion: null,
        dependencyCount: null,
        allowed: false,
        reason: 'stage-source-first',
      };
    const candidate = this.projects.candidates(id).find((entry) => entry.id === release);
    if (!candidate) throw new Error('Unknown Node candidate');
    const { dependencyPlan: plan, sourceIntegrity } = candidate;
    if (sourceIntegrity !== 'verified') {
      return {
        release,
        port: state?.port ?? null,
        nodeVersion: null,
        npmVersion: null,
        missingTools: [],
        conflicts: [],
        dependencyIssues: [],
        dependencyCount: plan.dependencyCount,
        allowed: false,
        reason: 'source-must-be-re-staged',
      };
    }
    const tools = this.toolchain(plan, versions);
    const { nodeVersion, npmVersion } = tools;
    const clean = this.dependenciesReady(id, release, plan);
    let environmentReady = true;
    try {
      resolveNodeRuntimeEnvironment(
        this.projectRoot,
        id,
        this.projects.release(id, release).source.manifest,
      );
    } catch {
      environmentReady = false;
    }
    const dependencyIssues = [
      ...plan.lockReview.missingDirectEntries.map((name) => 'missing-lock:' + name),
      ...plan.lockReview.unreviewedSources.map((name) => 'source-review:' + name),
      ...plan.lockReview.installScripts.map((name) => 'install-script:' + name),
    ];
    return {
      release,
      port: state?.port ?? null,
      missingTools: tools.missingTools,
      nodeVersion,
      npmVersion,
      conflicts: tools.conflicts,
      dependencyIssues,
      dependencyCount: plan.dependencyCount,
      allowed: tools.status !== 'blocked' && clean && environmentReady,
      reason:
        tools.status === 'blocked'
          ? 'missing-or-unsupported-toolchain'
          : !environmentReady
            ? 'runtime-configuration-or-data-unverified'
            : clean
              ? 'ready-for-explicit-local-deploy'
              : plan.commands.build !== null && this.packagesReady(id, release, plan)
                ? 'build-artifact-not-verified'
                : 'dependencies-or-build-need-separate-approval',
    };
  }
  /** Review immutable candidate dependencies without npm, network or service writes. */
  reviewDependencySetup(id: string): {
    release: string;
    status: 'not-required' | 'review-required' | 'prepared' | 'blocked';
    dependencyCount: number;
    installRequired: boolean;
    buildRequired: boolean;
    installCommand: readonly string[] | null;
    buildCommand: readonly string[] | null;
    blockers: string[];
    executed: false;
  } {
    const candidate = this.projects.inspect(id).candidateRelease;
    if (!candidate) throw new RangeError('Stage a Node candidate before dependency review');
    const { plan } = this.projects.release(id, candidate); // Verify source hashes.
    const toolchain = this.toolchain(plan);
    const blockers = [
      ...toolchain.missingTools.map((name) => 'missing-tool:' + name),
      ...toolchain.conflicts,
      ...plan.lockReview.missingDirectEntries.map((name) => 'missing-lock:' + name),
      ...plan.lockReview.unreviewedSources.map((name) => 'unreviewed-source:' + name),
      ...plan.lockReview.installScripts.map((name) => 'install-script:' + name),
    ];
    const installRequired = plan.dependencyCount > 0;
    const buildRequired = plan.commands.build !== null;
    const prepared = installRequired && this.packagesReady(id, candidate, plan);
    return {
      release: candidate,
      status: blockers.length
        ? 'blocked'
        : prepared
          ? 'prepared'
          : installRequired || buildRequired
            ? 'review-required'
            : 'not-required',
      dependencyCount: plan.dependencyCount,
      installRequired,
      buildRequired,
      // These are proposed argv, never evaluated as shell or executed here.
      installCommand: installRequired
        ? buildRequired
          ? SAFE_NPM_BUILD_CI_COMMAND
          : SAFE_NPM_CI_COMMAND
        : null,
      buildCommand: buildRequired ? ['npm', 'run', 'build'] : null,
      blockers,
      executed: false,
    };
  }

  /** Fixed native syntax validation; reads a proven release but never executes its source. */
  private checkReleaseSyntax(id: string, release: string) {
    return checkNodeReleaseSyntax(this.projects.release(id, release).folder, release);
  }
  checkBuild(
    id: string,
    release: string,
  ): {
    release: string;
    status: 'syntax-valid' | 'syntax-invalid';
    executed: false;
  } {
    // Syntax inspection needs the fixed Node binary, not an npm version probe.
    // Re-attest the exact staged candidate; do not grant deploy or run permission.
    const candidate = this.projects.inspect(id).candidateRelease;
    if (candidate !== release || !RELEASE.test(release)) {
      throw new Error('Node source admission unavailable');
    }
    const source = this.projects.release(id, release);
    if (!this.dependenciesReady(id, release, source.plan)) {
      throw new Error('Node syntax check requires prepared dependencies and no build');
    }
    return this.checkReleaseSyntax(id, release);
  }
  /** Read-only identity for distinguishing a live collector from historical data. */
  trafficProcess(id: string): ProcessProof | null {
    const state = this.record(id);
    if (!state?.activeRelease || !state.process) return null;
    const current = this.observe(id, state.activeRelease);
    return current !== 'down' &&
      current !== 'unknown' &&
      current.pid === state.process.pid &&
      current.ticks === state.process.ticks
      ? current
      : null;
  }
  status(
    id: string,
    includeMetrics = false,
  ): {
    state: 'not-provisioned' | 'stopped' | 'running' | 'unknown';
    port: number | null;
    activeRelease: string | null;
    lastGoodRelease: string | null;
    previousGoodRelease: string | null;
    desired: 'stopped' | 'running';
    history: RuntimeRecord['history'];
    healthDecision: HealthDecision;
    metrics?: ReturnType<typeof readOwnedNodeMetrics>;
  } {
    const state = this.record(id);
    if (!state)
      return {
        state: 'not-provisioned',
        port: null,
        activeRelease: null,
        lastGoodRelease: null,
        previousGoodRelease: null,
        desired: 'stopped',
        history: [],
        healthDecision: { action: 'none', reason: 'not-provisioned', nextEligibleAtMs: null },
      };
    let uptimeSeconds: number | null = null;
    const current = state.activeRelease
      ? this.observe(id, state.activeRelease, Infinity, (seconds) => {
          uptimeSeconds = seconds;
        })
      : this.unitState(id) === 'down'
        ? 'down'
        : 'unknown';
    const matches =
      current !== 'down' &&
      current !== 'unknown' &&
      state.process?.pid === current.pid &&
      state.process.ticks === current.ticks;
    const observed = current === 'down' ? 'stopped' : matches ? 'running' : 'unknown';
    const nowMs = Date.now();
    let attempts = 0;
    for (const event of [...state.history].reverse()) {
      if (event.action !== 'failed') break;
      attempts++;
    }
    const lastFailure = [...state.history].reverse().find((event) => event.action === 'failed');
    const healthDecision = evaluateHealthPolicy(
      { readinessTimeoutMs: 10000, cooldownMs: 30000, maxAttempts: 3 },
      {
        desired: state.desired,
        observed,
        ready: null, // PID ownership is not an HTTP readiness signal.
        requestedAtMs: null,
        lastAttemptAtMs: lastFailure ? Math.min(nowMs, Date.parse(lastFailure.at)) : null,
        attempts,
        nowMs,
        owned: true, // The exact runit registry/marker was re-attested by record().
        manuallyDisabled: state.desired === 'stopped',
      },
    );
    return {
      state: current === 'down' ? 'stopped' : matches ? 'running' : 'unknown',
      port: state.port,
      activeRelease: state.activeRelease,
      lastGoodRelease: state.lastGoodRelease,
      previousGoodRelease: state.previousGoodRelease ?? null,
      desired: state.desired,
      history: state.history,
      healthDecision,
      ...(includeMetrics && current !== 'down' && current !== 'unknown' && matches
        ? { metrics: readOwnedNodeMetrics(current, uptimeSeconds) }
        : {}),
    };
  }
  /** New runit directories are discovered asynchronously by the installed service-daemon. */
  private async awaitSupervisor(id: string): Promise<void> {
    const { service } = this.context(id);
    const ready = await pollOwnedNode(
      async (deadline) => {
        const status = await readUnitStatusAsync(service, deadline);
        return status !== null && /^(?:run|down): /.test(status) ? true : null;
      },
      120,
      30000,
    );
    if (!ready) throw new Error('Existing Termux runit did not discover owned Node unit');
  }
  private async settle(
    id: string,
    release: string,
    port: number,
    nonce: string,
  ): Promise<ProcessProof> {
    const result = await pollOwnedNode(
      async (deadline) => {
        const proof = await this.observeAsync(id, release, deadline);
        const timeout = Math.floor(Math.min(1500, deadline - performance.now()));
        if (
          proof === 'down' ||
          proof === 'unknown' ||
          timeout <= 0 ||
          !(await probeOwnedNodeReadiness(port, nonce, timeout))
        )
          return null;
        const after = await this.observeAsync(id, release, deadline);
        return after !== 'down' &&
          after !== 'unknown' &&
          after.pid === proof.pid &&
          after.ticks === proof.ticks
          ? proof
          : null;
      },
      40,
      10000,
    );
    if (!result) throw new Error('Node runtime failed exact-owner readiness');
    return result;
  }
  private async halt(id: string, state: RuntimeRecord): Promise<void> {
    if (!state.activeRelease) {
      if (this.unitState(id) !== 'down')
        throw new Error('Unattributed runit process: stop refused');
      return;
    }
    const process = this.observe(id, state.activeRelease);
    if (
      process === 'unknown' ||
      (process !== 'down' &&
        (!state.process ||
          state.process.pid !== process.pid ||
          state.process.ticks !== process.ticks))
    )
      throw new Error('Unsafe runit owner identity: stop refused');
    const result = await this.admin.apply('stop', state.unit);
    if (result.result?.exit !== 0) throw new Error('Runit stop rejected');
    const release = state.activeRelease;
    const stopped = await pollOwnedNode(
      async (deadline) =>
        (await this.observeAsync(id, release, deadline)) === 'down' &&
        (!state.recovery?.pending || (!!state.process && nodePidAbsent(state.process.pid))) &&
        (await portFree(state.port))
          ? true
          : null,
      40,
      10000,
    );
    if (!stopped) throw new Error('Owned Node process stop not verified');
  }
  private async initialize(id: string, port: number, release: string): Promise<RuntimeRecord> {
    checkedDirectory(this.serviceRoot);
    checkedDirectory(this.logRoot);
    const { service, unit } = this.context(id);
    if (!absent(service)) throw new Error('Existing service cannot be adopted');
    const log = path.join(this.logRoot, unit);
    if (!absent(log)) throw new Error('Existing log path cannot be adopted');
    mkdirSync(service, { mode: 0o700 });
    mkdirSync(path.join(service, 'log'), { mode: 0o700 });
    mkdirSync(log, { mode: 0o700 });
    writeFileSync(path.join(service, 'down'), '', { flag: 'wx', mode: 0o600 });
    writeFileSync(path.join(service, 'log', 'run'), nodeLogRun(log), { flag: 'wx', mode: 0o700 });
    const nonce = randomBytes(24).toString('hex');
    this.script(id, release, port, nonce);
    const state: RuntimeRecord = {
      schema: 1,
      owner: 'pockethost-node-runit',
      projectId: id,
      unit,
      port,
      desired: 'stopped',
      activeRelease: null,
      lastGoodRelease: null,
      previousGoodRelease: null,
      process: null,
      readinessNonce: nonce,
      history: [],
    };
    this.writeState(id, state);
    // Only the attested creator enrolls; never adopt discovered services.
    const unitMarker = JSON.parse(privateText(path.join(service, UNIT_MARKER))) as UnitRecord;
    if (
      unitMarker.owner !== 'pockethost-node-runit' ||
      unitMarker.unit !== unit ||
      unitMarker.projectId !== id ||
      !/^[a-f0-9]{64}$/.test(unitMarker.runDigest)
    ) {
      throw new Error('Owned Node service provenance is unavailable');
    }
    this.admin.registerProvisioned(unit, {
      target: service,
      runSha256: unitMarker.runDigest,
    });
    return state;
  }
  async deploy(
    id: string,
    release: string,
    approved: boolean,
    rollback = false,
  ): Promise<ReturnType<NodeRunitHost['status']>> {
    if (approved !== true) throw new Error('Explicit owned runtime approval required');
    if (!RELEASE.test(release)) throw new RangeError('Invalid Node release ID');
    if (rollback) {
      const state = this.record(id);
      if (!state?.previousGoodRelease || state.previousGoodRelease !== release)
        throw new Error('No verified prior good release for rollback');
      const dependencyPlan = this.projects.release(id, release).plan;
      if (
        !this.dependenciesReady(id, release, dependencyPlan) ||
        this.toolchain(dependencyPlan).status === 'blocked'
      )
        throw new Error('Rollback dependencies or Node toolchain unavailable');
    } else {
      const plan = this.preview(id);
      if (!plan.allowed || plan.release !== release)
        throw new Error('Dependency/toolchain plan not authorized');
    }
    return this.withLifecycleLocks(id, async () => {
      if (!rollback && this.projects.inspect(id).candidateRelease !== release) {
        throw new Error('Node source candidate changed during admission');
      }
      const source = this.projects.release(id, release); // Re-attest under lock.
      resolveNodeRuntimeEnvironment(this.projectRoot, id, source.source.manifest);
      let state = this.record(id);
      // Reject a duplicate before expensive dependency/build reads: the owned
      // release identity is already known under the exclusive lifecycle lock.
      if (!rollback && state?.activeRelease === release)
        throw new Error('Node release already active; use Start or Restart instead');
      if (rollback && state?.previousGoodRelease !== release)
        throw new Error('Rollback target changed during admission');
      if (
        !this.dependenciesReady(id, release, source.plan) ||
        this.toolchain(source.plan).status === 'blocked'
      )
        throw new Error('Release dependencies unverified: existing service retained');
      // Fail a malformed candidate *before* stopping the last working service.
      // Node --check parses source without executing it or installing packages.
      if (this.checkReleaseSyntax(id, release).status !== 'syntax-valid') {
        throw new Error('Node release syntax invalid: existing service retained');
      }
      // Re-attest fallback source, packages and tools before stopping live service.
      const recoveryRelease = state?.lastGoodRelease;
      if (recoveryRelease && recoveryRelease !== release) {
        const recovery = this.projects.release(id, recoveryRelease);
        resolveNodeRuntimeEnvironment(this.projectRoot, id, recovery.source.manifest);
        if (
          !this.dependenciesReady(id, recoveryRelease, recovery.plan) ||
          this.toolchain(recovery.plan).status === 'blocked' ||
          this.checkReleaseSyntax(id, recoveryRelease).status !== 'syntax-valid'
        )
          throw new Error('Previous healthy Node release is not recoverable: update refused');
      }
      if (!state) {
        const reservations = new Set<number>();
        for (const otherProject of this.projects.list()) {
          if (otherProject.id === id) continue;
          const other = this.record(otherProject.id);
          if (other) reservations.add(other.port);
        }
        const port = await selectUnreservedNodePort(reservations, portFree);
        state = await this.initialize(id, port, release);
      }
      if (!state.activeRelease && !(await portFree(state.port)))
        throw new Error('Owned port not free');
      // A release change is explicit; do not recover an interrupted transition.
      this.recoveryIntent(state, 'stopped');
      this.writeState(id, state);
      if (state.activeRelease) await this.halt(id, state);
      await this.awaitSupervisor(id);
      if (this.unitState(id) !== 'down') {
        throw new Error('Unattributed runit process: deployment refused');
      }
      const prior = state.lastGoodRelease;
      const nonce = randomBytes(24).toString('hex');
      this.script(id, release, state.port, nonce);
      state.readinessNonce = nonce;
      // Persist the new unit digest/nonce before invoking runit. On a crash,
      // recovery fails closed rather than interpreting stale markers as owners.
      this.writeState(id, state);
      try {
        const result = await this.admin.apply('once', state.unit);
        if (result.result?.exit !== 0) throw new Error('Runit one-shot start rejected');
        const proof = await this.settle(id, release, state.port, nonce);
        state.activeRelease = release;
        if (prior && prior !== release) state.previousGoodRelease = prior;
        state.lastGoodRelease = release;
        state.process = proof;
        this.recoveryIntent(state, 'running');
        state.desired = 'running';
        this.history(state, rollback ? 'rollback' : prior ? 'update' : 'start', release);
        this.writeState(id, state);
      } catch (error) {
        this.history(state, 'failed', release);
        state.desired = 'stopped';
        state.process = null;
        state.activeRelease = null;
        this.writeState(id, state);
        // Do not signal an unknown process; retain evidence and refuse adoption.
        const observed = this.observe(id, release);
        if (observed !== 'down') {
          if (observed === 'unknown')
            throw new Error('Failed start identity unknown; manual review required');
          const result = await this.admin.apply('stop', state.unit);
          if (result.result?.exit !== 0) throw new Error('Failed start cleanup refused');
        }
        if (prior) {
          // The previous proof can change even while the new release starts.
          // Never attempt an automatic rollback without re-attesting it.
          const recovery = this.projects.release(id, prior);
          if (
            !this.dependenciesReady(id, prior, recovery.plan) ||
            this.toolchain(recovery.plan).status === 'blocked' ||
            this.checkReleaseSyntax(id, prior).status !== 'syntax-valid'
          )
            throw new Error('Rollback source no longer verified; manual recovery required');
          for (let n = 0; n < 40 && !(await portFree(state.port)); n++) await pause();
          if (!(await portFree(state.port))) throw new Error('Failed release still occupies port');
          const restoreNonce = randomBytes(24).toString('hex');
          this.script(id, prior, state.port, restoreNonce);
          state.readinessNonce = restoreNonce;
          this.writeState(id, state);
          const result = await this.admin.apply('once', state.unit);
          if (result.result?.exit !== 0) throw new Error('Rollback start refused');
          const proof = await this.settle(id, prior, state.port, restoreNonce);
          state.activeRelease = prior;
          state.lastGoodRelease = prior;
          state.process = proof;
          this.recoveryIntent(state, 'running');
          state.desired = 'running';
          this.history(state, 'rollback', prior);
          this.writeState(id, state);
        }
        throw error;
      }
      return this.status(id);
    });
  }
  private async withLifecycleLocks<T>(id: string, operation: () => Promise<T>): Promise<T> {
    const { folder } = this.context(id);
    const globalLock = path.join(this.projectRoot, '.node-ports.lock');
    const globalFd = openSync(globalLock, 'wx', 0o600);
    closeSync(globalFd);
    const lock = path.join(folder, '.node-runtime.lock');
    try {
      const fd = openSync(lock, 'wx', 0o600);
      closeSync(fd);
    } catch (error) {
      rmSync(globalLock, { force: true });
      throw error;
    }
    try {
      return await operation();
    } finally {
      rmSync(lock, { force: true });
      rmSync(globalLock, { force: true });
    }
  }
  /** Explicit one-shot resume of the last verified release; never adopts a runit process. */
  async start(id: string, approved: boolean): Promise<ReturnType<NodeRunitHost['status']>> {
    if (approved !== true) throw new Error('Explicit owned start approval required');
    return this.withLifecycleLocks(id, () => this.startLocked(id));
  }
  async recoverySettings(id: string, change?: unknown) {
    const apply = async () => {
      const state = this.record(id);
      if (!state) return null;
      const record = readRecoveryRecord(state.recovery, 'stopped');
      if (change === undefined) return recoverySettingsView(record);
      state.recovery = updateRecoverySettings(record, change);
      this.writeState(id, state);
      return recoverySettingsView(state.recovery);
    };
    return change === undefined ? apply() : this.withLifecycleLocks(id, apply);
  }
  async recover(id: string): Promise<boolean> {
    // A no-op sweep must not invalidate an open deletion review by touching
    // the project directory with a transient lifecycle lock. Recheck all
    // recovery admission under the lock before any possible launch.
    if (this.record(id)?.desired !== 'running') return false;
    return this.withLifecycleLocks(id, async () => {
      const state = this.record(id);
      const recovery = readRecoveryRecord(state?.recovery, 'stopped');
      if (
        !state?.activeRelease ||
        state.lastGoodRelease !== state.activeRelease ||
        state.desired !== 'running' ||
        recovery.desired !== 'running' ||
        recovery.pending ||
        (!recovery.restoreOnBoot && !recovery.restartOnCrash) ||
        !nodeResumeAllowed(state, true) ||
        this.unitState(id) !== 'down'
      )
        return false;
      return (await this.startLocked(id, true)) !== null;
    });
  }
  private async startLocked(id: string): Promise<ReturnType<NodeRunitHost['status']>>;
  private async startLocked(
    id: string,
    automatic: true,
  ): Promise<ReturnType<NodeRunitHost['status']> | null>;
  private async startLocked(id: string, automatic = false) {
    const state = this.record(id);
    if (!state?.activeRelease || state.lastGoodRelease !== state.activeRelease)
      throw new Error('No verified active Node release to resume');
    if (!nodeResumeAllowed(state, automatic) || this.unitState(id) !== 'down')
      throw new Error('Owned Node service is not safely stopped');
    if (!(await portFree(state.port))) throw new Error('Owned Node port is occupied');
    const release = this.projects.release(id, state.activeRelease);
    if (
      !this.dependenciesReady(id, state.activeRelease, release.plan) ||
      this.toolchain(release.plan).status === 'blocked'
    )
      throw new Error('Node release dependencies or toolchain no longer supported');
    if (this.checkReleaseSyntax(id, state.activeRelease).status !== 'syntax-valid')
      throw new Error('Node release source syntax invalid');
    if (
      !nodeResumeAllowed(state, automatic) ||
      this.unitState(id) !== 'down' ||
      !(await portFree(state.port))
    ) {
      if (automatic) return null;
      throw new Error('Owned Node stop evidence changed');
    }
    if (automatic) {
      const attempt = prepareVerifiedRecovery(readRecoveryRecord(state.recovery, 'stopped'));
      if (!attempt) return null;
      state.recovery = attempt;
      this.writeState(id, state);
    } else if (state.desired === 'running') {
      this.recoveryIntent(state, 'stopped');
      state.desired = 'stopped';
      state.process = null;
      this.writeState(id, state);
    }
    const nonce = randomBytes(24).toString('hex');
    this.script(id, state.activeRelease, state.port, nonce);
    state.readinessNonce = nonce;
    this.writeState(id, state);
    try {
      const result = await this.admin.apply('once', state.unit);
      if (result.result?.exit !== 0) throw new Error('Runit one-shot start rejected');
      const proof = await this.settle(id, state.activeRelease, state.port, nonce);
      state.process = proof;
      if (automatic && state.recovery) state.recovery = recordRecoveredRunning(state.recovery);
      else this.recoveryIntent(state, 'running');
      state.desired = 'running';
      this.history(state, 'start', state.activeRelease);
      this.writeState(id, state);
    } catch (error) {
      // Uncertain automatic starts retain their durable attempt and prior proof.
      if (automatic) throw error;
      state.process = null;
      state.desired = 'stopped';
      this.history(state, 'failed', state.activeRelease);
      this.writeState(id, state);
      // A failed start may have left a process behind. Never signal an
      // unverified PID or automatically retry; require manual review.
      if (this.observe(id, state.activeRelease) !== 'down')
        throw new Error('Node start unconfirmed; inspect the owned process before retrying');
      throw error;
    }
    return this.status(id);
  }
  /** Read-only restore preflight. Never signals a service or changes the active release. */
  rollbackPreview(id: string): {
    release: string | null;
    allowed: boolean;
    reason: string;
  } {
    const state = this.record(id);
    const target = state?.previousGoodRelease ?? null;
    if (!target) return { release: null, allowed: false, reason: 'no-previous-good-release' };
    if (state?.activeRelease === target)
      return { release: target, allowed: false, reason: 'release-already-active' };
    if (this.status(id).state === 'unknown')
      return { release: target, allowed: false, reason: 'owned-process-identity-unknown' };
    try {
      const candidate = this.projects.release(id, target);
      resolveNodeRuntimeEnvironment(this.projectRoot, id, candidate.source.manifest);
      if (!this.dependenciesReady(id, target, candidate.plan)) {
        return {
          release: target,
          allowed: false,
          reason: 'rollback-dependencies-or-build-unverified',
        };
      }
      if (this.toolchain(candidate.plan).status === 'blocked') {
        return { release: target, allowed: false, reason: 'rollback-toolchain-blocked' };
      }
      if (this.checkReleaseSyntax(id, target).status !== 'syntax-valid') {
        return { release: target, allowed: false, reason: 'rollback-source-syntax-invalid' };
      }
      return { release: target, allowed: true, reason: 'previous-release-verified' };
    } catch {
      return { release: target, allowed: false, reason: 'rollback-release-not-verifiable' };
    }
  }

  async rollback(id: string, approved: boolean): Promise<ReturnType<NodeRunitHost['status']>> {
    if (approved !== true) throw new Error('Explicit owned rollback approval required');
    const state = this.record(id);
    if (!state?.previousGoodRelease) throw new Error('No prior healthy Node release');
    return this.deploy(id, state.previousGoodRelease, approved, true);
  }
  async stop(id: string, approved: boolean): Promise<ReturnType<NodeRunitHost['status']>> {
    if (approved !== true) throw new Error('Explicit owned stop required');
    return this.withLifecycleLocks(id, () => this.stopLocked(id));
  }
  private async stopLocked(id: string): Promise<ReturnType<NodeRunitHost['status']>> {
    const state = this.record(id);
    if (!state) throw new Error('No owned Node unit to stop');
    this.recoveryIntent(state, 'stopped');
    this.writeState(id, state);
    await this.halt(id, state);
    if (state.recovery?.pending)
      state.recovery = finishRecoveryAttempt(state.recovery, state.recovery.revision, 'stopped');
    state.process = null;
    state.desired = 'stopped';
    if (state.activeRelease) this.history(state, 'stop', state.activeRelease);
    this.writeState(id, state);
    return this.status(id);
  }
  /** Explicit sequential restart under one pair of existing ownership locks. */
  async restart(id: string, approved: boolean): Promise<ReturnType<NodeRunitHost['status']>> {
    if (approved !== true) throw new Error('Explicit owned restart approval required');
    return this.withLifecycleLocks(id, async () => {
      const observed = this.status(id);
      if (
        observed.state !== 'running' ||
        !observed.activeRelease ||
        observed.lastGoodRelease !== observed.activeRelease
      )
        throw new Error('No verified running Node release to restart');
      await this.stopLocked(id);
      return this.startLocked(id);
    });
  }
  async removeProject(id: string, approval: unknown) {
    return retireNodeProject({
      root: this.projectRoot,
      id,
      approval,
      inspect: () => this.projects.inspect(id),
      record: () => this.record(id),
      stopped: async () => {
        const state = this.record(id);
        return !!state && this.unitState(id) === 'down' && (await portFree(state.port));
      },
      detach: async (destination) => {
        const state = this.record(id);
        if (
          !state ||
          state.desired !== 'stopped' ||
          state.process !== null ||
          this.unitState(id) !== 'down'
        )
          throw new Error('Node unit no longer safely stopped');
        const { service } = this.context(id);
        await this.admin.retireProvisionedNode(id, service, destination);
      },
      catalog: () => this.projects.list(),
    });
  }
  /** Current loopback readiness of the *same* verified process and release. */
  async health(
    id: string,
    deadline = Infinity,
  ): Promise<{
    state: 'not-provisioned' | 'stopped' | 'running' | 'unknown';
    release: string | null;
    ready: boolean | null;
  }> {
    if (performance.now() >= deadline) return { state: 'unknown', release: null, ready: null };
    const state = this.record(id);
    if (!state) return { state: 'not-provisioned', release: null, ready: null };
    const release = state.activeRelease;
    if (!release || state.desired !== 'running') {
      return {
        state: this.unitState(id, deadline) === 'down' ? 'stopped' : 'unknown',
        release,
        ready: null,
      };
    }
    const before = this.observe(id, release, deadline);
    if (before === 'down') return { state: 'stopped', release, ready: null };
    if (
      before === 'unknown' ||
      !state.process ||
      before.pid !== state.process.pid ||
      before.ticks !== state.process.ticks
    ) {
      return { state: 'unknown', release, ready: null };
    }
    const timeout = Math.floor(Math.min(1500, deadline - performance.now()));
    if (timeout <= 0) return { state: 'unknown', release, ready: null };
    const ready = await observeOwnedNodeReadiness(state.port, state.readinessNonce, timeout);
    if (performance.now() >= deadline) return { state: 'unknown', release, ready: null };
    const current = this.record(id);
    const after = this.observe(id, release, deadline);
    if (
      performance.now() >= deadline ||
      !current ||
      current.activeRelease !== release ||
      current.readinessNonce !== state.readinessNonce ||
      current.desired !== 'running' ||
      !current.process ||
      current.process.pid !== before.pid ||
      current.process.ticks !== before.ticks ||
      after === 'down' ||
      after === 'unknown' ||
      after.pid !== before.pid ||
      after.ticks !== before.ticks
    ) {
      return { state: 'unknown', release, ready: null };
    }
    return { state: 'running', release, ready };
  }
  /** Reuse exact owned runtime and nonce readiness; never accept an external port. */
  async publicationTarget(id: string): Promise<{ projectId: string; port: number } | null> {
    const before = this.record(id);
    if (!before?.activeRelease || !before.process || before.desired !== 'running') return null;
    const health = await this.health(id, performance.now() + 5000);
    if (
      health.state !== 'running' ||
      health.ready !== true ||
      health.release !== before.activeRelease
    )
      return null;
    const after = this.record(id);
    if (
      !after ||
      after.desired !== 'running' ||
      after.activeRelease !== before.activeRelease ||
      after.port !== before.port ||
      after.readinessNonce !== before.readinessNonce ||
      after.process?.pid !== before.process.pid ||
      after.process.ticks !== before.process.ticks
    )
      return null;
    return { projectId: id, port: after.port };
  }
  /** Source output remains private to direct-loopback admin sessions. */
  async previewLocalResponse(id: string): Promise<{
    release: string;
    port: number;
    body: string;
  }> {
    const state = this.record(id);
    if (
      !state?.activeRelease ||
      !state.process ||
      state.desired !== 'running' ||
      this.status(id).state !== 'running'
    ) {
      throw new Error('No verified running Node release available for local preview');
    }
    if (!(await probeOwnedNodeReadiness(state.port, state.readinessNonce))) {
      throw new Error('Owned Node readiness has not been verified');
    }
    const body = await readBoundedNodePreview(state.port);
    const after = this.observe(id, state.activeRelease);
    if (
      after === 'down' ||
      after === 'unknown' ||
      after.pid !== state.process.pid ||
      after.ticks !== state.process.ticks
    )
      throw new Error('Node runtime identity changed during preview');
    return { release: state.activeRelease, port: state.port, body };
  }
  logs(id: string): { lines: string[] } {
    const state = this.record(id);
    if (!state) return { lines: [] };
    return this.admin.logs(state.unit);
  }
  /** Internal catalog facts; legacy catalog and registry contracts stay unchanged. */
  catalogRuntimeFacts() {
    return readNodeCatalogRuntimeFacts({
      listIds: () => this.projects.list().map((project) => project.id),
      readRecord: (id) => this.record(id),
      observe: (id, release, deadline) => this.observe(id, release, deadline),
      unitState: (id, deadline) => this.unitState(id, deadline),
      ticks: observedTicks,
      now: () => performance.now(),
    });
  }
  registryProjection() {
    const entries = this.projects.list().map((project) => {
      const status = this.status(project.id);
      return {
        id: project.id,
        kind: project.kind,
        port: status.port,
        registered: status.state !== 'not-provisioned',
      };
    });
    const declarations = projectNodeHostingDeclarations(entries);
    createHostingRegistries(declarations); // Reject collisions; does not confer process authority.
    return declarations;
  }
}
