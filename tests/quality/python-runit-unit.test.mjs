import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  PythonRunitUnit,
  PYTHON_ARCHIVE_INTENT,
  readPythonUnitLaunch,
} from '../../src/modules/host/python-runit-unit.ts';
import { TermuxServiceAdmin } from '../../src/modules/host/termux-service-admin.ts';
import { runPythonRunitEntry } from '../../src/modules/host/python-runit-entry.ts';

function fixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'python-runit-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ['services', 'logs', 'registry', 'source', 'venv', 'data']) {
    mkdirSync(path.join(root, dir), { mode: 0o700 });
  }
  const serviceRoot = path.join(root, 'services');
  const admin = new TermuxServiceAdmin(serviceRoot, path.join(root, 'registry/services.json'));
  const unit = new PythonRunitUnit(serviceRoot, path.join(root, 'logs'), admin);
  const id = 'python-' + 'a'.repeat(32);
  const folder = path.join(serviceRoot, id);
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
  return { unit, admin, id, folder, spec };
}

test('provisions an initially down unit in the existing runit registry', (t) => {
  const { unit, admin, id, folder, spec } = fixture(t);
  const record = unit.provision(id, spec, () => {});
  assert.equal(admin.isRegistered(id), true);
  assert.equal(readFileSync(path.join(folder, 'down'), 'utf8'), '');
  assert.deepEqual(unit.verify(id), record);
  const file = path.join(folder, 'python-launch.json');
  assert.deepEqual(readPythonUnitLaunch(file, record.configDigest).spec, spec);
  assert.throws(() => unit.provision(id, spec, () => {}), /reconciliation/);
});

test('refuses launch specification drift and foreign unit collision', (t) => {
  const { unit, id, folder, spec } = fixture(t);
  const record = unit.provision(id, spec, () => {});
  const file = path.join(folder, 'python-launch.json');
  writeFileSync(file, JSON.stringify({ ...spec, port: 19301 }));
  assert.throws(() => unit.verify(id), /identity unverified/);
  assert.throws(() => readPythonUnitLaunch(file, record.configDigest), /specification changed/);
  assert.throws(() => unit.provision(id, spec, () => {}), /reconciliation/);
});

test('refuses an existing unregistered unit and non-start specification', (t) => {
  const { unit, id, folder, spec } = fixture(t);
  assert.throws(
    () => unit.provision(id, { ...spec, phase: 'initialize' }, () => {}),
    /requires a start plan/,
  );
  mkdirSync(folder, { mode: 0o700 });
  assert.throws(() => unit.provision(id, spec, () => {}), /reconciliation/);
});

test('runit entry executes the exact pinned start plan and reports child exit', async (t) => {
  const { unit, id, folder, spec } = fixture(t);
  const record = unit.provision(id, spec, () => {});
  const config = path.join(folder, 'python-launch.json');
  const before = process.listenerCount('SIGTERM');
  let launches = 0;
  const launch = async (actual, marker, signal) => {
    launches++;
    assert.deepEqual(actual, spec);
    assert.equal(marker, path.join(folder, 'python-session.jsonl'));
    assert.equal(signal.aborted, false);
    assert.equal(process.listenerCount('SIGTERM'), before + 1);
    return { code: 7, signal: null };
  };
  assert.equal(await runPythonRunitEntry([config, record.configDigest], launch), 7);
  assert.equal(process.listenerCount('SIGTERM'), before);
  await assert.rejects(
    runPythonRunitEntry([config, '0'.repeat(64)], launch),
    /specification changed/,
  );
  await assert.rejects(runPythonRunitEntry([config], launch), /Expected pinned/);
  assert.equal(launches, 1);
  assert.equal(process.listenerCount('SIGTERM'), before);
});

test('pending Python archive prevents any new runit launch', async (t) => {
  const { unit, id, folder, spec } = fixture(t);
  const record = unit.provision(id, spec, () => {});
  writeFileSync(path.join(folder, PYTHON_ARCHIVE_INTENT), record.configDigest, { mode: 0o600 });
  const config = path.join(folder, 'python-launch.json');
  await assert.rejects(
    runPythonRunitEntry([config, record.configDigest], async () => {
      assert.fail('archive intent must prevent launch');
    }),
    /launch identity/,
  );
});
