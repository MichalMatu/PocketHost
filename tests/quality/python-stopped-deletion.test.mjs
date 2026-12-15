import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { mkdirSync, mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { PythonProjectHost } from '../../src/modules/host/python-project-host.ts';
import { PythonProjectRuntime } from '../../src/modules/host/python-project-runtime.ts';
import { inspectStoppedProvisionedPython } from '../../src/modules/host/python-archive-preflight.ts';
import { readRunitRegistry, writeRunitRegistry } from '../../src/modules/host/termux-runit-registry.ts';

test('stopped Python deletion admission verifies unit, registry, release and data without effects', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'python-stopped-delete-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const name of ['projects', 'services', 'logs', 'registry'])
    mkdirSync(path.join(root, name), { mode: 0o700 });
  const projectRoot = path.join(root, 'projects');
  const serviceRoot = path.join(root, 'services');
  const registerFile = path.join(root, 'registry/services.json');
  const projects = new PythonProjectHost(projectRoot);
  const host = new PythonProjectRuntime({
    projectRoot, snapshotRoot: path.join(root, 'snapshots'), serviceRoot,
    logRoot: path.join(root, 'logs'), registerFile, container: 'pockethost-python-qa',
    free: async () => true,
    lifecycleEffects: { status: async () => 'down: fixture', portFree: async () => true },
  });
  const a = projects.create('Stopped deletion fixture');
  const staged = projects.stage(a.id, null, {
    repository: 'owner/repo', commit: 'a'.repeat(40), directory: '',
    files: { 'server.py': Buffer.from('print(1)') },
    runtime: {
      source: { entrypoint: 'server.py', requirementsFile: null, frontendDirectory: null },
      profile: 'debian12-arm64', guestPackages: [], entrypointArgs: [], initializationArgs: null,
    },
    http: { hostEnvironment: 'HOST', portEnvironment: 'PORT', readinessPath: '/health' },
    data: { layout: 'environment', bindings: [{ environment: 'DB_URL', path: 'db/app.db', format: 'sqlite-url' }] },
    frontend: null, environment: {},
  });
  const release = staged.candidateRelease;
  const folder = path.join(projectRoot, a.id, 'releases', release);
  mkdirSync(path.join(folder, 'venv'), { mode: 0o700 });
  mkdirSync(path.join(folder, 'venv/bin'), { mode: 0o700 });
  writeFileSync(path.join(folder, 'venv/bin/python'), '', { mode: 0o700 });
  writeFileSync(path.join(folder, '.python-venv-prepared.json'), JSON.stringify({
    profile: 'debian12-arm64', requirementsSha256: null,
  }), { mode: 0o600 });
  const provisioned = await host.provision(a.id, release, [], true);
  const data = path.join(projectRoot, a.id, 'data/db/app.db');
  writeFileSync(data, 'fixture data', { mode: 0o600 });
  const options = { ...host.archiveContext(), container: 'pockethost-python-qa' };
  const registry = readRunitRegistry(registerFile);
  const ready = await inspectStoppedProvisionedPython(options, a.id);
  assert.equal(ready.state, 'attested-stopped');
  assert.equal(ready.activeRelease, release);
  assert.equal(ready.port, provisioned.port);
  assert.equal(ready.portReserved, false);
  await assert.rejects(inspectStoppedProvisionedPython({ ...options, status: async () => 'run: fixture' }, a.id), /stopped/);
  await assert.rejects(inspectStoppedProvisionedPython({ ...options, free: async () => false }, a.id), /unoccupied/);
  writeRunitRegistry(registerFile, []);
  await assert.rejects(inspectStoppedProvisionedPython(options, a.id), /collision/);
  writeRunitRegistry(registerFile, registry);
  const run = path.join(serviceRoot, a.id, 'run');
  const original = readFileSync(run);
  writeFileSync(run, 'changed');
  await assert.rejects(inspectStoppedProvisionedPython(options, a.id), /identity/);
  writeFileSync(run, original);
  writeFileSync(data, 'changed data');
  assert.notEqual((await inspectStoppedProvisionedPython(options, a.id)).revision, ready.revision);
  assert.equal(readFileSync(data, 'utf8'), 'changed data');
  assert.deepEqual(readRunitRegistry(registerFile), registry);
  assert.equal(existsSync(path.join(serviceRoot, a.id)), true);
  assert.equal(existsSync(path.join(projectRoot, '.retired', a.id)), false);
});
