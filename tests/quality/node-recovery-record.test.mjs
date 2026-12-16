import assert from 'node:assert/strict';
import test from 'node:test';
import { lstatSync, mkdtempSync, mkdirSync, rmSync, utimesSync } from 'node:fs';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { NodeRunitHost } from '../../src/modules/host/node-runit-host.ts';
import { nodeHostingUnitName } from '../../src/shared/node-hosting-projection.ts';
import { stored } from '../../src/modules/host/node-runit-records.ts';
import { readHostingBootId } from '../../src/modules/host/hosting-recovery-boot.ts';

function fixture(t) {
  const home = mkdtempSync(path.join(os.tmpdir(), 'ph-runit-'));
  const root = path.join(home, 'projects');
  const serviceRoot = path.join(home, 'services');
  const logRoot = path.join(home, 'logs');
  mkdirSync(serviceRoot, { mode: 0o700 });
  mkdirSync(logRoot, { mode: 0o700 });
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const projects = new NodeProjectHost(root);
  const project = projects.create('Runit example');
  return {
    home,
    root,
    serviceRoot,
    logRoot,
    projects,
    project,
    host: new NodeRunitHost(root, serviceRoot, logRoot),
  };
}

test('Node recovery record preserves legacy defaults and rejects inconsistent persisted intent', (t) => {
  const { project } = fixture(t);
  const state = {
    schema: 1,
    owner: 'pockethost-node-runit',
    projectId: project.id,
    unit: nodeHostingUnitName(project.id),
    port: 19300,
    desired: 'stopped',
    activeRelease: null,
    lastGoodRelease: null,
    process: null,
    readinessNonce: 'a'.repeat(48),
    history: [],
  };
  assert.deepEqual(stored(JSON.stringify(state), project.id), state);
  const recovery = {
    schema: 1,
    desired: 'stopped',
    restoreOnBoot: true,
    restartOnCrash: true,
    revision: 1,
    attempts: 0,
    lastAttemptAtMs: null,
    pending: false,
  };
  assert.deepEqual(stored(JSON.stringify({ ...state, recovery }), project.id).recovery, recovery);
  assert.throws(
    () =>
      stored(
        JSON.stringify({ ...state, recovery: { ...recovery, desired: 'running' } }),
        project.id,
      ),
    /Unsafe Node recovery intent/,
  );
  assert.throws(
    () => stored(JSON.stringify({ ...state, recovery: { ...recovery, revision: 0 } }), project.id),
    /Invalid recovery record/,
  );
});

test('Node manual stop persists intent before halt and settles only after verified stop', async (t) => {
  const { project, host } = fixture(t);
  const state = {
    desired: 'running',
    activeRelease: 'r-' + 'a'.repeat(32),
    process: { pid: 123, ticks: '456' },
    history: [],
    recovery: {
      schema: 1,
      desired: 'running',
      restoreOnBoot: true,
      restartOnCrash: true,
      revision: 3,
      attempts: 1,
      lastAttemptAtMs: 100,
      pending: true,
    },
  };
  let saved = structuredClone(state);
  host.record = () => structuredClone(saved);
  host.writeState = (_, value) => {
    saved = structuredClone(value);
  };
  host.status = () => ({ state: saved.desired });
  host.halt = async () => {
    assert.equal(saved.recovery.desired, 'stopped');
    assert.equal(saved.recovery.pending, true);
    assert.deepEqual(saved.process, state.process);
    throw new Error('stop unverified');
  };
  await assert.rejects(host.stop(project.id, true), /stop unverified/);
  assert.equal(saved.desired, 'running');
  assert.equal(saved.recovery.revision, 4);
  host.halt = async () => {
    assert.equal(saved.recovery.desired, 'stopped');
    assert.equal(saved.recovery.pending, true);
  };
  await host.stop(project.id, true);
  assert.equal(saved.desired, 'stopped');
  assert.equal(saved.process, null);
  assert.equal(saved.recovery.revision, 6);
  assert.equal(saved.recovery.pending, false);
  assert.equal(saved.recovery.restartOnCrash, true);
});

test('Node automatic recovery admits only a verified stopped opted-in release', async (t) => {
  const { project, projects, host } = fixture(t);
  const listener = createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  const release = 'r-' + 'a'.repeat(32);
  let saved = {
    desired: 'running',
    activeRelease: release,
    lastGoodRelease: release,
    process: null,
    port,
    unit: nodeHostingUnitName(project.id),
    history: [],
    recovery: {
      schema: 1,
      desired: 'running',
      restoreOnBoot: false,
      restartOnCrash: false,
      revision: 1,
      attempts: 0,
      lastAttemptAtMs: null,
      pending: false,
      bootId: readHostingBootId(),
    },
  };
  host.record = () => structuredClone(saved);
  host.writeState = (_, value) => {
    saved = structuredClone(value);
  };
  host.unitState = () => 'down';
  projects.release = () => ({ plan: {} });
  host.projects.release = projects.release;
  host.dependenciesReady = () => true;
  host.toolchain = () => ({ status: 'review-required' });
  host.checkReleaseSyntax = () => ({ status: 'syntax-valid' });
  host.script = () => {
    assert.equal(saved.recovery.pending, true);
    assert.equal(saved.recovery.attempts, 1);
  };
  let starts = 0;
  host.admin.apply = async (command) => {
    assert.equal(command, 'once');
    starts += 1;
    return { result: { exit: 0 } };
  };
  host.settle = async () => ({ pid: process.pid, ticks: '123' });
  host.status = () => ({ state: 'running' });
  assert.equal(await host.recover(project.id), false);
  saved.recovery.restartOnCrash = true;
  assert.equal(await host.recover(project.id), false);
  saved.process = { pid: process.pid, ticks: '123' };
  assert.equal(await host.recover(project.id), false);
  const former = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
  await once(former, 'exit');
  saved.process = { pid: former.pid, ticks: '123' };
  assert.equal(await host.recover(project.id), true);
  assert.equal(starts, 1);
  assert.equal(saved.recovery.pending, false);
  assert.equal(saved.recovery.attempts, 1);
  assert.equal(await host.recover(project.id), false);
  assert.equal(starts, 1);

  // The explicit checked Start bypasses opt-in, not ownership or pending checks.
  await assert.rejects(host.start(project.id, true), /safely stopped/);
  saved.process = { pid: former.pid, ticks: '123' };
  saved.recovery.pending = true;
  await assert.rejects(host.start(project.id, true), /safely stopped/);
  saved.recovery.pending = false;
  host.script = () => {
    assert.equal(saved.desired, 'stopped');
    assert.equal(saved.process, null);
    assert.equal(saved.recovery.desired, 'stopped');
  };
  await host.start(project.id, true);
  assert.equal(starts, 2);
  assert.equal(saved.desired, 'running');
  assert.equal(saved.recovery.desired, 'running');
  assert.equal(saved.recovery.attempts, 0);
});

test('Node recovery leaves draft and manually stopped project deletion metadata unchanged', async (t) => {
  const { root, project, host } = fixture(t);
  const folder = path.join(root, project.id);
  const old = new Date('2026-01-01T00:00:00Z');
  utimesSync(folder, old, old);
  const before = lstatSync(folder);
  assert.equal(await host.recover(project.id), false);
  host.record = () => ({ desired: 'stopped' });
  assert.equal(await host.recover(project.id), false);
  const after = lstatSync(folder);
  assert.equal(after.mtimeMs, before.mtimeMs);
  assert.equal(after.ctimeMs, before.ctimeMs);
});

test('Node recovery rechecks manual stop after acquiring the lifecycle lock', async (t) => {
  const { project, host } = fixture(t);
  const states = [{ desired: 'running' }, { desired: 'stopped' }];
  host.record = () => states.shift();
  host.startLocked = async () => assert.fail('Recovery must not start after manual stop');
  assert.equal(await host.recover(project.id), false);
  assert.equal(states.length, 0);
});
