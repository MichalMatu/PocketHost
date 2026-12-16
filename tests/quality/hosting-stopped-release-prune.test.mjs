import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
  readFileSync,
  existsSync,
  closeSync,
  symlinkSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { activeReleasePrune } from '../../src/modules/host/hosting-active-release-prune.ts';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import { PythonProjectHost } from '../../src/modules/host/python-project-host.ts';
import { PythonProjectRuntime } from '../../src/modules/host/python-project-runtime.ts';
import { inspectStoppedProvisionedNode } from '../../src/modules/host/node-archive-preflight.ts';
import { inspectStoppedProvisionedPython } from '../../src/modules/host/python-archive-preflight.ts';
import {
  readRunitRegistry,
  writeRunitRegistry,
} from '../../src/modules/host/termux-runit-registry.ts';
import { digest, runScript, nodeLogRun } from '../../src/modules/host/node-runit-probes.ts';
import { nodeHostingUnitName } from '../../src/shared/node-hosting-projection.ts';

test('stopped Node release prune preserves runtime, data and rollback references', async (t) => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'node-archive-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = path.join(home, 'projects');
  const serviceRoot = path.join(home, 'services');
  const logRoot = path.join(home, 'logs');
  const nodeDataRoot = path.join(home, 'data');
  for (const dir of [serviceRoot, logRoot, nodeDataRoot]) mkdirSync(dir, { mode: 0o700 });
  const registerFile = path.join(home, 'registry.json');
  const projects = new NodeProjectHost(root);
  const project = projects.create('Archive fixture');
  const id = project.id;
  const input = {
    packageJson: { name: 'fixture', version: '1.0.0', scripts: { start: 'node server.mjs' } },
    packageLock: {
      name: 'fixture',
      version: '1.0.0',
      lockfileVersion: 3,
      packages: { '': { name: 'fixture', version: '1.0.0' } },
    },
    serverSource: 'console.log("fixture")',
  };
  const old = projects.stage(id, input).project.candidateRelease;
  const prior = projects.stage(id, {
    ...input,
    serverSource: 'console.log("prior")',
  }).project.candidateRelease;
  const staged = projects.stage(id, {
    ...input,
    serverSource: 'console.log("active")',
  }).project;
  const release = staged.candidateRelease;
  const name = nodeHostingUnitName(id);
  const service = path.join(serviceRoot, name);
  const logs = path.join(logRoot, name);
  const folder = path.join(root, id);
  for (const dir of [
    service,
    logs,
    path.join(service, 'log'),
    path.join(service, 'supervise'),
    path.join(service, 'log/supervise'),
    path.join(nodeDataRoot, id),
    path.join(nodeDataRoot, id, 'db'),
  ])
    mkdirSync(dir, { mode: 0o700 });
  const put = (file, value, mode = 0o600) => writeFileSync(file, value, { mode });
  const state = {
    schema: 1,
    owner: 'pockethost-node-runit',
    projectId: id,
    unit: name,
    port: 19300,
    desired: 'stopped',
    activeRelease: release,
    lastGoodRelease: release,
    previousGoodRelease: null,
    process: null,
    readinessNonce: 'a'.repeat(48),
    history: [],
  };
  put(path.join(folder, '.pockethost-node-runtime.json'), JSON.stringify(state));
  const run = runScript(
    path.join(folder, 'releases', release),
    state.port,
    state.readinessNonce,
  );
  const log = nodeLogRun(logs);
  put(path.join(service, 'run'), run, 0o700);
  put(path.join(service, 'log/run'), log, 0o700);
  put(path.join(service, 'down'), '');
  put(
    path.join(service, '.pockethost-node-unit.json'),
    JSON.stringify({
      schema: 1,
      owner: state.owner,
      projectId: id,
      unit: name,
      port: state.port,
      readinessNonce: state.readinessNonce,
      runDigest: digest(run),
      logDigest: digest(log),
    }),
  );
  for (const name of ['supervise/ok', 'log/supervise/ok'])
    assert.equal(spawnSync('mkfifo', [path.join(service, name)]).status, 0);
  const file = path.join(nodeDataRoot, id, 'db/app.db');
  put(file, 'fixture data');
  put(path.join(logs, 'current'), 'fixture log');
  const preflight = {
    root,
    serviceRoot,
    logRoot,
    registerFile,
    nodeDataRoot,
    free: async () => true,
    status: async () => 'down: fixture',
  };
  // Package-manager links are opaque deletion entries, never followed.
  const dependency = path.join(folder, 'releases', release, 'node_modules');
  mkdirSync(dependency, { mode: 0o700 });
  mkdirSync(path.join(dependency, '.bin'), { mode: 0o700 });
  const external = path.join(home, 'protected-target');
  put(external, 'preserve target');
  symlinkSync(external, path.join(dependency, '.bin', 'fixture'));
  symlinkSync('../missing-package/bin', path.join(dependency, '.bin', 'dangling'));
  const registry = [
    { name, target: service, addedAt: '2026-12-15T00:00:00Z', runSha256: digest(run) },
  ];
  await assert.rejects(inspectStoppedProvisionedNode(preflight, id), /collision/);
  writeRunitRegistry(registerFile, registry);
  const context = { ...preflight, kind: 'node', pythonContainer: '' };
  const attest = (id) => inspectStoppedProvisionedNode(preflight, id);
  const prune = (target, revision) => activeReleasePrune(context, attest, id, target, revision);
  await assert.rejects(prune(release), /Protected/);
  await assert.rejects(prune(prior), /Protected/);
  const review = await prune(old);
  await assert.rejects(prune(old, '0'.repeat(64)), /revision changed/);
  assert.deepEqual(await prune(old, review.revision), {
    deleted: old,
    revision: review.revision,
  });
  assert.equal(existsSync(path.join(folder, 'releases', old)), false);
  assert.equal((await attest(id)).activeRelease, release);
  assert.equal(projects.inspect(id).previousCandidate, prior);
  assert.equal(readFileSync(file, 'utf8'), 'fixture data');
  assert.deepEqual(readRunitRegistry(registerFile), registry);
  assert.equal(readFileSync(external, 'utf8'), 'preserve target');
});

test('stopped Python release prune preserves runtime and data', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'python-stopped-delete-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const name of ['projects', 'services', 'logs', 'registry'])
    mkdirSync(path.join(root, name), { mode: 0o700 });
  const projectRoot = path.join(root, 'projects');
  const serviceRoot = path.join(root, 'services');
  const registerFile = path.join(root, 'registry/services.json');
  const projects = new PythonProjectHost(projectRoot);
  const fds = [];
  t.after(() => {
    for (const fd of fds.splice(0)) closeSync(fd);
  });
  const host = new PythonProjectRuntime({
    projectRoot,
    snapshotRoot: path.join(root, 'snapshots'),
    serviceRoot,
    logRoot: path.join(root, 'logs'),
    registerFile,
    container: 'pockethost-python-qa',
    free: async () => true,
    retirementRun: async () => {
      for (const fd of fds.splice(0)) closeSync(fd);
      return { exit: 0, output: '' };
    },
    lifecycleEffects: { status: async () => 'down: fixture', portFree: async () => true },
  });
  const a = projects.create('Stopped deletion fixture');
  const input = {
    repository: 'owner/repo',
    commit: 'a'.repeat(40),
    directory: '',
    files: { 'server.py': Buffer.from('print(1)') },
    runtime: {
      source: { entrypoint: 'server.py', requirementsFile: null, frontendDirectory: null },
      profile: 'debian12-arm64',
      guestPackages: [],
      entrypointArgs: [],
      initializationArgs: null,
    },
    http: { hostEnvironment: 'HOST', portEnvironment: 'PORT', readinessPath: '/health' },
    data: {
      layout: 'environment',
      bindings: [{ environment: 'DB_URL', path: 'db/app.db', format: 'sqlite-url' }],
    },
    frontend: null,
    environment: {},
  };
  const old = projects.stage(a.id, null, input).candidateRelease;
  const staged = projects.stage(a.id, old, {
    ...input,
    commit: 'b'.repeat(40),
    files: { 'server.py': Buffer.from('print(2)') },
  });
  const release = staged.candidateRelease;
  const folder = path.join(projectRoot, a.id, 'releases', release);
  mkdirSync(path.join(folder, 'venv'), { mode: 0o700 });
  mkdirSync(path.join(folder, 'venv/bin'), { mode: 0o700 });
  writeFileSync(path.join(folder, 'venv/bin/python'), '', { mode: 0o700 });
  writeFileSync(
    path.join(folder, '.python-venv-prepared.json'),
    JSON.stringify({
      profile: 'debian12-arm64',
      requirementsSha256: null,
    }),
    { mode: 0o600 },
  );
  await host.provision(a.id, release, [], true);
  const data = path.join(projectRoot, a.id, 'data/db/app.db');
  writeFileSync(data, 'fixture data', { mode: 0o600 });
  const options = { ...host.archiveContext(), container: 'pockethost-python-qa' };
  const registry = readRunitRegistry(registerFile);
  const context = { ...options, kind: 'python', pythonContainer: options.container };
  const attest = (id) => inspectStoppedProvisionedPython(options, id);
  const prune = (target, revision) => activeReleasePrune(context, attest, a.id, target, revision);
  await assert.rejects(prune(release), /Protected/);
  const review = await prune(old);
  await assert.rejects(prune(old, '0'.repeat(64)), /revision changed/);
  assert.deepEqual(await prune(old, review.revision), {
    deleted: old,
    revision: review.revision,
  });
  assert.equal(existsSync(path.join(projectRoot, a.id, 'releases', old)), false);
  assert.equal((await attest(a.id)).activeRelease, release);
  assert.equal(readFileSync(data, 'utf8'), 'fixture data');
  assert.deepEqual(readRunitRegistry(registerFile), registry);
});
