#!/usr/bin/env node
/**
 * One-shot, operator-requested PocketHost DEV refresh. Never adopt a listener
 * or manage any service other than the already registered pockethost-panel.
 * Requires verified owned-panel preflight, rollback and live readiness.
 * Optional QA suites are separately owner-authorized, not a release prerequisite.
 */
import { spawnSync } from 'node:child_process';
import {
  readFileSync,
  readdirSync,
  readlinkSync,
  lstatSync,
  realpathSync,
  statSync,
} from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyUiChanges } from '../../scripts/dev/ui-sync-policy.mjs';
import { assertUxLock } from '../../scripts/quality/check-ux-lock.mjs';
import { TermuxServiceAdmin } from '../../src/modules/host/termux-service-admin.ts';
import { ManagedAgentHost, managedAgentRoot } from '../../src/modules/host/managed-agent.ts';
import { setTimeout as sleep } from 'node:timers/promises';

const home = os.homedir();
const prefix = '/data/data/com.termux/files/usr';
const service = prefix + '/var/service/pockethost-panel';
const watchdog = prefix + '/var/service/pockethost-panel-watch';
const ownerFile = path.join(home, '.local/state/pockethost/panel-owner.json');
const gatewayFile = path.join(home, '.local/state/pockethost/lan-gateway.json');
const agentService = path.join(home, '.local/state/local-agent/termux/runit/services/termux-agent');
const globalServiceRoot = prefix + '/var/service';
const a8LiveRoot = path.join(home, 'Projects/PocketHost-A8-DEV');

function requireCondition(value, reason) {
  if (!value) throw new Error(reason);
}

function command(file, args, cwd, timeout = 15000) {
  const r = spawnSync(file, args, {
    cwd,
    encoding: 'utf8',
    timeout,
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 100000,
  });
  requireCondition(
    r.status === 0 && !r.error,
    'Command refused: ' + path.basename(file) + ' ' + args[0],
  );
  return r.stdout.trim();
}

function git(root, ...args) {
  return command(prefix + '/bin/git', args, root, args[0] === 'fetch' ? 150000 : 30000);
}

function status(servicePath) {
  const text = command(prefix + '/bin/sv', ['status', servicePath], home, 8000);
  requireCondition(/^(?:run|down):\s/.test(text), 'Ambiguous runit service state');
  const match = /^run:\s+\S+:\s+\(pid (\d+)\)/.exec(text);
  return { running: !!match, pid: match ? Number(match[1]) : null };
}

function readRecord(file) {
  const meta = lstatSync(file);
  requireCondition(meta.isFile() && !meta.isSymbolicLink(), 'Linked or missing ownership record');
  return JSON.parse(readFileSync(file, 'utf8'));
}

function fixedServiceRecord(dir, root) {
  const meta = lstatSync(dir);
  requireCondition(
    meta.isDirectory() && !meta.isSymbolicLink(),
    'Service not a real runit directory',
  );
  const rootRecord = lstatSync(dir + '/owner-root');
  requireCondition(
    rootRecord.isFile() && !rootRecord.isSymbolicLink(),
    'Linked or missing runit owner root',
  );
  requireCondition(
    readFileSync(dir + '/owner-root', 'utf8').trim() === root,
    'Unexpected runit service owner',
  );
  requireCondition(!lstatSync(dir + '/run').isSymbolicLink(), 'Linked runit launcher');
}

function startTicks(pid) {
  const line = readFileSync('/proc/' + pid + '/stat', 'utf8');
  const part = line
    .slice(line.lastIndexOf(')') + 2)
    .trim()
    .split(/\s+/);
  requireCondition(/^\d+$/.test(part[19] ?? ''), 'Malformed Linux process identity');
  return part[19];
}

export function assertPanelRunitIdentity(e) {
  const { owner, gateway, root, head, pid, servicePid, ticks, cwd, argv, processUid, expectedUid } =
    e;
  requireCondition(owner?.managedBy === 'termux-runit/pockethost-panel', 'Not runit-owned');
  requireCondition(
    owner.pid === pid && gateway?.pid === pid && servicePid === pid,
    'Runit PID mismatch',
  );
  requireCondition(
    owner.startTicks === ticks && gateway.startTicks === ticks,
    'Process start ticks changed',
  );
  requireCondition(
    owner.cwd === root + '/apps/admin' && gateway.cwd === owner.cwd && cwd === owner.cwd,
    'Process cwd mismatch',
  );
  requireCondition(
    owner.sourceSha === head && gateway.sourceSha === head,
    'Active source SHA mismatch',
  );
  requireCondition(owner.port === 8787 && gateway.owner === 'PocketHost', 'Unknown panel owner');
  requireCondition(
    gateway.adminPort === 18878 && gateway.sitePort === 18879,
    'Unexpected gateway ports',
  );
  requireCondition(gateway.managedBy === owner.managedBy, 'Gateway owner manager mismatch');
  requireCondition(processUid === expectedUid, 'Unexpected process OS user');
  const expectedArgv = [
    prefix + '/bin/node',
    root + '/apps/admin/node_modules/vite/bin/vite.js',
    '--host',
    '127.0.0.1',
    '--port',
    '8787',
    '--strictPort',
  ];
  requireCondition(
    Array.isArray(argv) &&
      argv.length === expectedArgv.length &&
      argv.every((arg, index) => arg === expectedArgv[index]),
    'Not the exact runit Node/Vite command',
  );
  return true;
}

/** Allow only verified UI-only Git fast-forward after a running Vite panel's HMR. */
export function assertHmrOnlySourceDrift({
  markerSha,
  gatewaySha,
  checkoutSha,
  ancestor,
  changedFiles,
}) {
  const sha = /^[0-9a-f]{40}$/;
  requireCondition(
    sha.test(markerSha) && sha.test(gatewaySha) && sha.test(checkoutSha),
    'Invalid owner source sha',
  );
  requireCondition(markerSha === gatewaySha, 'Owner marker source disagreement');
  if (markerSha !== checkoutSha) {
    requireCondition(ancestor === true, 'Owner source is not an ancestor');
    requireCondition(Array.isArray(changedFiles) && changedFiles.length > 0, 'No HMR source delta');
    requireCondition(classifyUiChanges(changedFiles).allowed, 'HMR source contains non-UI changes');
  }
  return markerSha;
}

function verifiedMarkerHead(root, owner, gateway, checkoutSha) {
  const markerSha = owner?.sourceSha;
  const gatewaySha = gateway?.sourceSha;
  requireCondition(
    typeof markerSha === 'string' && typeof gatewaySha === 'string',
    'Owner source record missing',
  );
  if (markerSha === checkoutSha) {
    return assertHmrOnlySourceDrift({
      markerSha,
      gatewaySha,
      checkoutSha,
      ancestor: true,
      changedFiles: [],
    });
  }
  git(root, 'merge-base', '--is-ancestor', markerSha, checkoutSha);
  const delta = git(root, 'diff', '--name-only', '--no-renames', '-z', markerSha, checkoutSha)
    .split(String.fromCharCode(0))
    .filter(Boolean);
  return assertHmrOnlySourceDrift({
    markerSha,
    gatewaySha,
    checkoutSha,
    ancestor: true,
    changedFiles: delta,
  });
}

function inspect(root, expectedHead) {
  fixedServiceRecord(service, root);
  fixedServiceRecord(watchdog, root);
  requireCondition(status(watchdog).running, 'Panel HTTP watchdog is down');
  const managed = status(service);
  requireCondition(
    managed.running && Number.isSafeInteger(managed.pid),
    'Owned panel service is down',
  );
  const pid = managed.pid;
  const owner = readRecord(ownerFile);
  const gateway = readRecord(gatewayFile);
  const verifiedHead = verifiedMarkerHead(root, owner, gateway, expectedHead);
  const privateLan =
    typeof gateway.bind === 'string' &&
    (/^10\./.test(gateway.bind) ||
      /^192\.168\./.test(gateway.bind) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(gateway.bind)) &&
    Object.values(os.networkInterfaces())
      .flat()
      .some(
        (iface) => iface?.family === 'IPv4' && !iface.internal && iface.address === gateway.bind,
      );
  requireCondition(gateway.bind === null || privateLan, 'Unapproved gateway interface');
  const rawArgv = readFileSync('/proc/' + pid + '/cmdline', 'utf8')
    .split('\0')
    .filter(Boolean);
  const cwd = realpathSync('/proc/' + pid + '/cwd');
  const evidence = {
    owner,
    gateway,
    root,
    head: verifiedHead,
    pid,
    servicePid: Number(readFileSync(service + '/supervise/pid', 'utf8').trim()),
    ticks: startTicks(pid),
    cwd,
    argv: rawArgv,
    processUid: statSync('/proc/' + pid).uid,
    expectedUid: process.getuid(),
  };
  assertPanelRunitIdentity(evidence);
  return { pid, ticks: evidence.ticks, gatewayHost: gateway.bind };
}

/** Admit only the specifically prepared PocketHost Agent; never adopt a foreign link. */
export function assertManagedAgentRegistration(link, target, expected, setup) {
  requireCondition(
    link &&
      target === expected &&
      (setup.state === 'prepared-disabled' || setup.state === 'configured') &&
      setup.service !== 'unverified',
    'Unverified PocketHost Agent registration',
  );
}

function externalStates() {
  const entries = readdirSync(globalServiceRoot).sort();
  const states = {};
  let ownedWorkers;
  for (const name of entries) {
    if (name === 'pockethost-panel' || name === 'pockethost-panel-watch') continue;
    requireCondition(/^[a-z][a-z0-9-]{1,63}$/.test(name), 'Unexpected runit service name');
    const target = path.join(globalServiceRoot, name);
    const meta = lstatSync(target);
    if (name === 'pockethost-local-agent') {
      // Treat the new service as protected, never as a generic worker.
      const expected = path.join(managedAgentRoot(home), 'runit/services/termux-agent');
      const before = new ManagedAgentHost().inspect();
      assertManagedAgentRegistration(
        meta.isSymbolicLink(),
        meta.isSymbolicLink() ? readlinkSync(target) : null,
        expected,
        before,
      );
      const observed = status(expected);
      const after = new ManagedAgentHost().inspect();
      requireCondition(
        readlinkSync(target) === expected &&
          before.state === after.state &&
          before.sourceSha === after.sourceSha &&
          before.binding?.installationId === after.binding?.installationId &&
          before.service === after.service &&
          observed.running === (after.service === 'running'),
        'PocketHost Agent changed during observation',
      );
      states[name] = observed.running ? 'run' : 'down';
      continue;
    }
    if (meta.isSymbolicLink()) {
      // The built-in provisioner publishes verified standalone workers as
      // absolute symlinks. Trust its exact registry, SHA and marker checks;
      // never bless a foreign or merely discovered link.
      if (!ownedWorkers) {
        ownedWorkers = new Set(
          new TermuxServiceAdmin()
            .list()
            .filter(
              (item) =>
                item.registered &&
                !item.protected &&
                item.identity === 'verified' &&
                item.control === 'standalone',
            )
            .map((item) => item.name),
        );
      }
      requireCondition(
        ownedWorkers.has(name) && readlinkSync(target) === path.join(prefix, 'var', 'sv', name),
        'Unverified external runit entry',
      );
    } else {
      requireCondition(meta.isDirectory(), 'Unverified external runit entry');
    }
    const previousLink = meta.isSymbolicLink() ? readlinkSync(target) : null;
    const state = status(target);
    if (previousLink !== null) {
      requireCondition(
        readlinkSync(target) === previousLink &&
          new TermuxServiceAdmin()
            .list()
            .some(
              (item) =>
                item.name === name &&
                item.registered &&
                !item.protected &&
                item.identity === 'verified' &&
                item.control === 'standalone',
            ),
        'External runit ownership changed during observation',
      );
    }
    states[name] = state.running ? 'run' : 'down';
  }
  const localAgent = status(agentService);
  states['termux-agent-private'] = localAgent.running ? 'run' : 'down';
  return states;
}

function probe(host, port, pathname) {
  return new Promise((resolve) => {
    const req = http.get({ hostname: host, port, path: pathname, timeout: 4000 }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
  });
}

async function panelReady(host) {
  const local = await probe('127.0.0.1', 8787, '/projects');
  if (local !== 200) return false;
  return host === null || (await probe(host, 18878, '/projects')) === 200;
}

async function waitForPanel(root, target, host, maxMs = 105000) {
  const deadline = Date.now() + maxMs;
  do {
    try {
      const inspected = inspect(root, target);
      if (await panelReady(host)) return inspected;
    } catch {
      // Runit may still be starting Vite or updating its exact owner record.
    }
    await sleep(1500);
  } while (Date.now() < deadline);
  throw new Error('Verified owned panel did not recover at exact target SHA');
}

async function waitForDown() {
  const deadline = Date.now() + 25000;
  do {
    const s = status(service);
    if (!s.running && (await probe('127.0.0.1', 8787, '/')) === null) return;
    await sleep(500);
  } while (Date.now() < deadline);
  throw new Error('Verified panel runit shutdown not completed');
}

/**
 * Inspect a trusted, already-running PocketHost DEV panel without fetching,
 * switching Git revisions, writing owner markers, signaling runit or restarting.
 * This deliberately never grants authority to deploy.
 */
export async function preflightPanel() {
  const root = realpathSync(process.cwd());
  requireCondition(
    process.platform === 'android' && root === a8LiveRoot && !lstatSync(root).isSymbolicLink(),
    'Not a dedicated PocketHost checkout',
  );
  requireCondition(
    git(root, 'remote', 'get-url', 'origin') === 'https://github.com/MichalMatu/PocketHost.git',
    'Unexpected Git remote',
  );
  requireCondition(git(root, 'status', '--porcelain') === '', 'Live checkout is dirty');
  const checkoutSha = git(root, 'rev-parse', 'HEAD');
  requireCondition(/^[a-f0-9]{40}$/.test(checkoutSha), 'Invalid checkout SHA');

  // inspect() verifies immutable runit registration, real PID/ticks/cwd/UID,
  // both owner markers and HMR-only SHA drift before returning.
  const existing = inspect(root, checkoutSha);
  const owner = readRecord(ownerFile);
  const external = externalStates();
  return summarizePreflight({
    markerSha: owner.sourceSha,
    checkoutSha,
    panelHttpOk: await panelReady(existing.gatewayHost),
    protectedBaselineAttested: Object.values(external).every(
      (state) => state === 'run' || state === 'down',
    ),
  });
}

/** No service paths, private data or arbitrary host details leave this summary. */
export function summarizePreflight({
  markerSha,
  checkoutSha,
  panelHttpOk,
  protectedBaselineAttested,
}) {
  requireCondition(
    /^[a-f0-9]{40}$/.test(markerSha) && /^[a-f0-9]{40}$/.test(checkoutSha),
    'Invalid source markers',
  );
  requireCondition(
    typeof panelHttpOk === 'boolean' && typeof protectedBaselineAttested === 'boolean',
    'Unverified readiness inputs',
  );
  const ready = panelHttpOk && protectedBaselineAttested;
  return {
    status: ready ? 'READ_ONLY_READY' : 'HOLD',
    mode: 'read-only',
    ownedPanel: 'verified',
    markerSha,
    checkoutSha,
    sourceDrift: markerSha === checkoutSha ? 'same' : 'verified-ui-hmr-only',
    panelHttp: panelHttpOk ? 'reachable' : 'unavailable',
    protectedServices: protectedBaselineAttested ? 'baseline-attested' : 'unverified',
    deployment: 'not-performed',
    restart: 'not-performed',
    nextStep: 'operator-review-required',
  };
}

async function refresh(target) {
  requireCondition(/^[a-f0-9]{40}$/.test(target ?? ''), 'Provide immutable full main SHA');
  const root = realpathSync(process.cwd());
  requireCondition(
    process.platform === 'android' && root === a8LiveRoot && !lstatSync(root).isSymbolicLink(),
    'Not a dedicated PocketHost checkout',
  );
  requireCondition(
    git(root, 'remote', 'get-url', 'origin') === 'https://github.com/MichalMatu/PocketHost.git',
    'Unexpected Git remote',
  );
  requireCondition(git(root, 'status', '--porcelain') === '', 'Live checkout is dirty');
  const oldSha = git(root, 'rev-parse', 'HEAD');
  const before = inspect(root, oldSha);
  requireCondition(
    await panelReady(before.gatewayHost),
    'Existing panel or private LAN unavailable',
  );
  const externalBefore = externalStates();
  requireCondition(
    Object.values(externalBefore).every((s) => s === 'run' || s === 'down'),
    'Ambiguous protected external service before refresh',
  );
  git(root, 'fetch', '--quiet', '--no-tags', 'origin', 'main');
  requireCondition(
    git(root, 'rev-parse', 'FETCH_HEAD') === target,
    'Remote main changed; pin new revision',
  );
  requireCondition(
    git(root, 'status', '--porcelain') === '',
    'Live worktree changed before refresh',
  );
  git(root, 'merge-base', '--is-ancestor', oldSha, target);
  assertUxLock(root, target);
  if (oldSha === target) {
    return { status: 'CURRENT', sha: oldSha, owned: before.pid };
  }

  let parked = false;
  let switched = false;
  try {
    // Explicit runit down/up avoids the stale npm/process-group assumption.
    inspect(root, oldSha);
    command(prefix + '/bin/sv', ['down', service], root, 10000);
    parked = true;
    await waitForDown();
    git(root, 'switch', '--quiet', '--detach', target);
    switched = true;
    requireCondition(
      git(root, 'rev-parse', 'HEAD') === target,
      'Git source did not reach pinned revision',
    );
    command(prefix + '/bin/sv', ['up', service], root, 10000);
    parked = false;
    const after = await waitForPanel(root, target, before.gatewayHost);
    const externalAfter = externalStates();
    requireCondition(
      JSON.stringify(externalAfter) === JSON.stringify(externalBefore),
      'Protected service changed during refresh',
    );
    return {
      status: 'PASS',
      from: oldSha,
      sha: target,
      ownedPid: after.pid,
      loopbackHttp: 200,
      lanHttp: before.gatewayHost === null ? null : 200,
      external: 'unchanged',
    };
  } catch (error) {
    const originalError = String(error?.message ?? error);
    let rollback = 'NOT_REQUIRED';
    if (parked || switched) {
      try {
        command(prefix + '/bin/sv', ['down', service], root, 10000);
        await waitForDown();
        if (switched) {
          requireCondition(
            git(root, 'status', '--porcelain') === '',
            'Refuse rollback over local changes',
          );
          git(root, 'switch', '--quiet', '--detach', oldSha);
        }
        command(prefix + '/bin/sv', ['up', service], root, 10000);
        await waitForPanel(root, oldSha, before.gatewayHost);
        rollback = 'PASS';
      } catch (failure) {
        rollback = 'FAILED: ' + String(failure?.message ?? failure).slice(0, 120);
      }
    }
    return { status: 'HOLD', error: originalError.slice(0, 160), rollback, oldSha, target };
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  (process.argv[2] === '--preflight' ? preflightPanel() : refresh(process.argv[2]))
    .then((out) => {
      console.log(JSON.stringify(out));
      if (!['PASS', 'CURRENT', 'READ_ONLY_READY'].includes(out.status)) process.exitCode = 1;
    })
    .catch((err) => {
      console.log(
        JSON.stringify({ status: 'HOLD', error: String(err?.message ?? err).slice(0, 160) }),
      );
      process.exitCode = 1;
    });
}
