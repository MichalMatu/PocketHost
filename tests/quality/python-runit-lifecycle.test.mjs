import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync, unlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  PythonRunitLifecycle,
  observePythonSession,
} from '../../src/modules/host/python-runit-lifecycle.ts';
import { PythonRunitUnit, readPythonUnitLaunch } from '../../src/modules/host/python-runit-unit.ts';
import { TermuxServiceAdmin } from '../../src/modules/host/termux-service-admin.ts';

function fixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'python-lifecycle-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ['services', 'logs', 'registry', 'source', 'venv', 'data']) {
    mkdirSync(path.join(root, dir), { mode: 0o700 });
  }
  const serviceRoot = path.join(root, 'services');
  const admin = new TermuxServiceAdmin(serviceRoot, path.join(root, 'registry/services.json'));
  const unit = new PythonRunitUnit(serviceRoot, path.join(root, 'logs'), admin);
  const id = 'python-' + 'b'.repeat(32);
  const folder = path.join(serviceRoot, id);
  const marker = path.join(folder, 'python-session.jsonl');
  const environmentFile = path.join(root, 'env.json');
  writeFileSync(environmentFile, '{}', { mode: 0o600 });
  const spec = {
    runtime: {
      source: { entrypoint: 'server.py', requirementsFile: null, frontendDirectory: null },
      profile: 'debian12-arm64',
      guestPackages: [],
      entrypointArgs: [],
      initializationArgs: null,
    },
    http: { hostEnvironment: 'HOST', portEnvironment: 'PORT', readinessPath: '/health' },
    data: { layout: 'environment', bindings: [] },
    sourceRoot: path.join(root, 'source'),
    venvRoot: path.join(root, 'venv'),
    dataRoot: path.join(root, 'data'),
    sourceEntries: ['server.py'],
    port: 19300,
    phase: 'start',
    container: 'pockethost-python-qa',
    environmentFile,
  };
  unit.provision(id, spec, () => {});
  let running = false;
  let proof = { launcher: 123, launcherTicks: '100', pid: 124, startTicks: '101' };
  const commands = [];
  const state = () => JSON.parse(readFileSync(path.join(folder, 'python-lifecycle.json'), 'utf8'));
  admin.apply = async (command, name) => {
    assert.equal(name, id);
    assert.equal(state().phase, command === 'once' ? 'starting' : 'stopping');
    if (command === 'stop') assert.equal(state().recovery.desired, 'stopped');
    commands.push(command);
    running = command === 'once';
    if (running) writeFileSync(marker, 'fixture', { mode: 0o600, flag: 'wx' });
    else unlinkSync(marker);
    return { changed: true, result: { exit: 0 } };
  };
  const effects = {
    status: async () => (running ? 'run: fixture' : 'down: fixture'),
    observe: () => (running ? proof : null),
    portFree: async () => !running,
    groupAbsent: () => !running,
    pidAbsent: () => !running,
    readiness: async () => running,
  };
  const host = new PythonRunitLifecycle(serviceRoot, unit, admin, effects);
  return {
    host,
    id,
    unit,
    folder,
    spec,
    commands,
    state,
    effects,
    marker,
    simulateCrash: () => {
      running = false;
    },
    changeProof: () => {
      proof = { ...proof, startTicks: '200' };
    },
  };
}

test('start, restart and stop persist intent before each owned runit command', async (t) => {
  const { host, id, commands, state } = fixture(t);
  assert.equal(await host.status(id), 'stopped');
  await host.start(id, true, () => {});
  assert.equal(await host.status(id), 'running');
  await host.restart(id, true, () => {});
  assert.equal(await host.status(id), 'running');
  await host.stop(id, true);
  assert.equal(await host.status(id), 'stopped');
  assert.equal(state().proof, null);
  assert.equal(state().recovery.desired, 'stopped');
  assert.equal(state().recovery.revision, 4);
  assert.equal(state().recovery.restoreOnBoot, false);
  assert.equal(state().recovery.restartOnCrash, false);
  assert.deepEqual(commands, ['once', 'stop', 'once', 'stop']);
});

test('unapproved start, occupied port and unresolved marker do not start a unit', async (t) => {
  const { host, id, effects, marker, commands } = fixture(t);
  await assert.rejects(
    host.start(id, false, () => {}),
    /not approved/,
  );
  effects.portFree = async () => false;
  await assert.rejects(
    host.start(id, true, () => {}),
    /occupied/,
  );
  writeFileSync(marker, 'unknown', { mode: 0o600 });
  await assert.rejects(
    host.start(id, true, () => {}),
    /Unresolved/,
  );
  assert.deepEqual(commands, []);
});

test('changed session is unknown and cannot be stopped or restarted', async (t) => {
  const { host, id, commands, changeProof, state } = fixture(t);
  await host.start(id, true, () => {});
  changeProof();
  assert.equal(await host.status(id), 'unknown');
  await assert.rejects(host.stop(id, true), /identity unverified/);
  assert.equal(state().recovery.desired, 'stopped');
  await assert.rejects(
    host.restart(id, true, () => {}),
    /identity unverified/,
  );
  assert.deepEqual(commands, ['once']);
});

test('explicit stop reconciles an exited failed Python start without killing a process', async (t) => {
  const { host, id, unit, folder, marker, effects, commands, state } = fixture(t);
  const proof = { launcher: 123, launcherTicks: '100', pid: 124, startTicks: '101' };
  const failed = { digest: unit.verify(id).configDigest, phase: 'starting', proof };
  const putFailed = () =>
    writeFileSync(path.join(folder, 'python-lifecycle.json'), JSON.stringify(failed), {
      mode: 0o600,
    });
  putFailed();
  await assert.rejects(host.stop(id, false), /not approved/);
  assert.equal(await host.status(id), 'unknown');
  writeFileSync(marker, 'unresolved', { mode: 0o600 });
  await assert.rejects(host.stop(id, true), /identity unverified/);
  unlinkSync(marker);
  effects.portFree = async () => false;
  await assert.rejects(host.stop(id, true), /identity unverified/);
  effects.portFree = async () => true;
  effects.pidAbsent = (pid) => pid !== proof.launcher;
  await assert.rejects(host.stop(id, true), /identity unverified/);
  effects.pidAbsent = () => true;
  effects.groupAbsent = () => false;
  await assert.rejects(host.stop(id, true), /identity unverified/);
  effects.groupAbsent = () => true;
  assert.equal(state().phase, 'starting');
  await host.stop(id, true);
  assert.equal(await host.status(id), 'stopped');
  assert.equal(state().proof, null);
  assert.deepEqual(commands, []);
  await host.start(id, true, () => {});
  assert.equal(await host.status(id), 'running');
});

test('missing runit process is never adopted from a marker', () => {
  assert.equal(observePythonSession('down: fixture', '/unused', '/unused', '0'.repeat(64)), null);
});

test('stopped release selection retains data and port and refreshes the registered script', async (t) => {
  const { host, id, unit, folder, spec, state, commands } = fixture(t);
  const old = unit.verify(id);
  const next = {
    ...spec,
    runtime: { ...spec.runtime, entrypointArgs: ['--fixture-revision-two'] },
  };
  await host.start(id, true, () => {});
  await assert.rejects(
    host.switchStoppedRelease(id, true, old.configDigest, next, () => {}),
    /verified stopped/,
  );
  await host.stop(id, true);
  const recovery = state().recovery;
  const selected = await host.switchStoppedRelease(id, true, old.configDigest, next, () => {});
  assert.deepEqual(state().recovery, recovery);
  assert.notEqual(selected, old.configDigest);
  assert.equal(unit.verify(id).configDigest, selected);
  assert.equal(state().digest, selected);
  assert.equal(await host.status(id), 'stopped');
  assert.deepEqual(
    readPythonUnitLaunch(path.join(folder, 'python-launch.json'), selected).spec,
    next,
  );
  assert.deepEqual(commands, ['once', 'stop']);
  const restored = await host.switchStoppedRelease(id, true, selected, spec, () => {});
  assert.equal(restored, old.configDigest);
  assert.equal(await host.status(id), 'stopped');
});

test('release selection refuses port drift and pending switch intent blocks launch', async (t) => {
  const { host, id, unit, folder, spec, commands } = fixture(t);
  const old = unit.verify(id);
  await assert.rejects(
    host.switchStoppedRelease(id, true, old.configDigest, { ...spec, port: 19301 }, () => {}),
    /unchanged data\/port/,
  );
  writeFileSync(path.join(folder, 'python-switch-intent.json'), '{}', { mode: 0o600 });
  assert.equal(await host.status(id), 'unknown');
  await assert.rejects(
    host.start(id, true, () => {}),
    /Invalid Python runit launch identity/,
  );
  assert.deepEqual(commands, []);
});

test('readiness recheck refuses stopped, changed and unready sessions without runit commands', async (t) => {
  const { host, id, unit, spec, effects, commands, changeProof } = fixture(t);
  const digest = unit.verify(id).configDigest;
  assert.equal(await host.ready(id, digest, spec.port), false);
  await host.start(id, true, () => {});
  assert.equal(await host.ready(id, digest, spec.port), true);
  assert.equal(await host.ready(id, '0'.repeat(64), spec.port), false);
  assert.equal(await host.ready(id, digest, spec.port + 1), false);
  effects.readiness = async () => false;
  assert.equal(await host.ready(id, digest, spec.port), false);
  effects.readiness = async () => {
    changeProof();
    return true;
  };
  assert.equal(await host.ready(id, digest, spec.port), false);
  assert.deepEqual(commands, ['once']);
});

test('explicit recovery checks stale session and absence before starting once', async (t) => {
  const { host, id, effects, marker, commands, state, simulateCrash, changeProof } = fixture(t);
  await host.start(id, true, () => {});
  const prior = state().proof;
  simulateCrash();
  writeFileSync(
    marker,
    JSON.stringify({ state: 'starting' }) +
      '\n' +
      JSON.stringify({ state: 'running', pid: prior.pid, startTicks: prior.startTicks }) +
      '\n',
  );
  effects.groupAbsent = () => false;
  await assert.rejects(
    host.recoverAndStart(id, true, () => {}),
    /stop evidence/,
  );
  assert.deepEqual(commands, ['once']);
  effects.groupAbsent = () => true;
  effects.pidAbsent = () => false;
  await assert.rejects(
    host.recoverAndStart(id, true, () => {}),
    /stop evidence/,
  );
  assert.deepEqual(commands, ['once']);
  effects.pidAbsent = () => true;
  await assert.rejects(
    host.recoverAndStart(id, false, () => {}),
    /previously verified/,
  );
  effects.portFree = async () => false;
  await assert.rejects(
    host.recoverAndStart(id, true, () => {}),
    /stop evidence/,
  );
  effects.portFree = async () => true;
  changeProof();
  await host.recoverAndStart(id, true, () => {});
  assert.equal(await host.status(id), 'running');
  assert.notEqual(state().proof.startTicks, prior.startTicks);
  assert.equal(state().recovery.desired, 'running');
  assert.equal(state().recovery.revision, 2);
  assert.deepEqual(commands, ['once', 'once']);
});

test('automatic Python recovery is opt-in, persists the attempt and keeps its budget', async (t) => {
  const { host, id, effects, marker, folder, commands, state, simulateCrash } = fixture(t);
  await host.start(id, true, () => {});
  assert.equal(await host.recover(id, () => {}), false);
  const prior = state();
  simulateCrash();
  writeFileSync(
    marker,
    JSON.stringify({ state: 'starting' }) +
      '\n' +
      JSON.stringify({
        state: 'running',
        pid: prior.proof.pid,
        startTicks: prior.proof.startTicks,
      }) +
      '\n',
  );
  assert.equal(await host.recover(id, () => {}), false);
  prior.recovery.restartOnCrash = true;
  const filename = path.join(folder, 'python-lifecycle.json');
  writeFileSync(filename, JSON.stringify(prior), { mode: 0o600 });
  effects.groupAbsent = () => false;
  await assert.rejects(
    host.recover(id, () => {}),
    /stop evidence/,
  );
  assert.equal(state().recovery.attempts, 0);
  assert.deepEqual(commands, ['once']);
  effects.groupAbsent = () => true;
  const ready = effects.readiness;
  effects.readiness = async (...args) => {
    assert.equal(state().recovery.pending, true);
    assert.equal(state().recovery.attempts, 1);
    return ready(...args);
  };
  assert.equal(await host.recover(id, () => {}), true);
  assert.equal(state().recovery.pending, false);
  assert.equal(state().recovery.attempts, 1);
  assert.equal(state().recovery.desired, 'running');
  assert.equal(await host.recover(id, () => {}), false);
  await host.stop(id, true);
  assert.equal(await host.recover(id, () => {}), false);
  assert.deepEqual(commands, ['once', 'once', 'stop']);
});
