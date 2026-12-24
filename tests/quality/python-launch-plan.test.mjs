import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPythonLaunchPlan } from '../../src/modules/host/python-launch-plan.ts';

const spec = {
  runtime: {
    source: { entrypoint: 'server.py', requirementsFile: null, frontendDirectory: null },
    profile: 'debian12-arm64',
    guestPackages: [],
    entrypointArgs: ['--local'],
    initializationArgs: ['-c', 'print("initialize")'],
  },
  http: { hostEnvironment: 'HOST', portEnvironment: 'PORT', readinessPath: '/health' },
  data: {
    layout: 'environment',
    bindings: [{ environment: 'DATABASE_URL', path: 'db/app.db', format: 'sqlite-url' }],
  },
  sourceRoot: '/owned/releases/r1/source',
  venvRoot: '/owned/releases/r1/venv',
  dataRoot: '/owned/data',
  sourceEntries: ['server.py', 'app'],
  port: 8765,
  phase: 'start',
  container: 'pockethost-python',
};

test('plans isolated guest launch with release venv and owned database URL', () => {
  const plan = buildPythonLaunchPlan(spec);
  assert.equal(plan.executable, '/data/data/com.termux/files/usr/bin/proot-distro');
  assert.deepEqual(plan.args, [
    'login',
    '--isolated',
    '--bind',
    '/owned/releases/r1/source:/mnt/pockethost-app',
    '--bind',
    '/owned/data:/mnt/pockethost-data',
    '--bind',
    '/owned/releases/r1/venv:/mnt/pockethost-venv',
    '--work-dir',
    '/mnt/pockethost-app',
    '--env',
    'PYTHONDONTWRITEBYTECODE=1',
    '--env',
    'HOST=127.0.0.1',
    '--env',
    'PORT=8765',
    '--env',
    'DATABASE_URL=sqlite:////mnt/pockethost-data/db/app.db',
    'pockethost-python',
    '--',
    '/mnt/pockethost-venv/bin/python',
    '-B',
    'server.py',
    '--local',
  ]);
  assert.deepEqual(plan.environment, {});
});

test('native uses the release interpreter and host data without PRoot', () => {
  const plan = buildPythonLaunchPlan({
    ...spec,
    runtime: { ...spec.runtime, profile: 'termux-native' },
  });
  assert.deepEqual(plan, {
    executable: '/owned/releases/r1/venv/bin/python',
    args: ['-B', 'server.py', '--local'],
    cwd: '/owned/releases/r1/source',
    environment: {
      PYTHONDONTWRITEBYTECODE: '1',
      HOST: '127.0.0.1',
      PORT: '8765',
      DATABASE_URL: 'sqlite:////owned/data/db/app.db',
    },
  });
});

test('fixed relative data stays in persistent root underneath nested source binds', () => {
  const plan = buildPythonLaunchPlan({
    ...spec,
    data: { layout: 'persistent-working-root', paths: ['app.db', 'uploads'] },
  });
  assert.deepEqual(plan.args.slice(0, 10), [
    'login',
    '--isolated',
    '--bind',
    '/owned/data:/mnt/pockethost-app',
    '--bind',
    '/owned/releases/r1/source/app:/mnt/pockethost-app/app',
    '--bind',
    '/owned/releases/r1/source/server.py:/mnt/pockethost-app/server.py',
    '--bind',
    '/owned/releases/r1/venv:/mnt/pockethost-venv',
  ]);
});

test('initialization is a separate direct Python argv and is not inferred', () => {
  assert.deepEqual(buildPythonLaunchPlan({ ...spec, phase: 'initialize' }).args.slice(-3), [
    '-B',
    '-c',
    'print("initialize")',
  ]);
  assert.throws(() =>
    buildPythonLaunchPlan({
      ...spec,
      phase: 'initialize',
      runtime: { ...spec.runtime, initializationArgs: null },
    }),
  );
});

test('rejects overlapping roots, unsafe binds, occupied layout names and invalid ports', () => {
  for (const patch of [
    { venvRoot: spec.sourceRoot + '/venv' },
    { dataRoot: '/owned/releases/r1/source' },
    { sourceRoot: '/owned:foreign' },
    { container: '--help' },
    { port: 80 },
    { port: 65536 },
  ]) {
    assert.throws(() => buildPythonLaunchPlan({ ...spec, ...patch }));
  }
  const fixed = { ...spec, data: { layout: 'persistent-working-root', paths: ['uploads'] } };
  for (const sourceEntries of [['uploads'], ['../app'], ['app', 'app'], []]) {
    assert.throws(() => buildPythonLaunchPlan({ ...fixed, sourceEntries }));
  }
});

test('managed bytecode policy cannot be reused as a port or data mapping', () => {
  assert.throws(() =>
    buildPythonLaunchPlan({
      ...spec,
      http: { ...spec.http, portEnvironment: 'PYTHONDONTWRITEBYTECODE' },
    }),
  );
  assert.throws(() =>
    buildPythonLaunchPlan({
      ...spec,
      data: {
        layout: 'environment',
        bindings: [{ environment: 'PYTHONDONTWRITEBYTECODE', path: 'db', format: 'path' }],
      },
    }),
  );
});
