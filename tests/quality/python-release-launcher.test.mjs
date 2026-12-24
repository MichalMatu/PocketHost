import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  launchPythonRelease,
  resolvePythonReleaseLaunch,
} from '../../src/modules/host/python-release-launcher.ts';

function fixture(t, profile = 'debian12-arm64') {
  const root = mkdtempSync(path.join(os.tmpdir(), 'python-release-launcher-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ['source', 'venv', 'data', 'venv/bin']) {
    mkdirSync(path.join(root, dir), { mode: 0o700 });
  }
  writeFileSync(path.join(root, 'venv/bin/python'), '', { mode: 0o700 });
  const environmentFile = path.join(root, 'environment.json');
  writeFileSync(environmentFile, JSON.stringify({ APP_SETTING: 'fixture-only-value' }), {
    mode: 0o600,
  });
  return {
    runtime: {
      source: { entrypoint: 'server.py', requirementsFile: null, frontendDirectory: null },
      profile,
      guestPackages: [],
      entrypointArgs: [],
      initializationArgs: ['-c', 'print("initialize")'],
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
}

test('guest configuration is bound privately and not included in launch arguments', (t) => {
  const spec = fixture(t);
  const plan = resolvePythonReleaseLaunch(spec);
  assert.ok(plan.args.includes(spec.environmentFile + ':/mnt/pockethost-launch-env.json'));
  assert.ok(plan.args.includes('PORT=19300'));
  assert.ok(plan.args.includes('PYTHONDONTWRITEBYTECODE=1'));
  assert.ok(plan.args.includes('/mnt/pockethost-venv/bin/python'));
  assert.equal(plan.args.at(-1), 'server.py');
  assert.equal(JSON.stringify(plan).includes('fixture-only-value'), false);
  assert.equal(plan.environment.APP_SETTING, undefined);
  assert.ok(plan.environment.PREFIX);
});

test('native configuration uses an explicit clean child environment', (t) => {
  const plan = resolvePythonReleaseLaunch(fixture(t, 'termux-native'));
  assert.equal(plan.environment.APP_SETTING, 'fixture-only-value');
  assert.equal(plan.environment.PORT, '19300');
  assert.equal(plan.environment.PYTHONDONTWRITEBYTECODE, '1');
  assert.equal(plan.args.at(-1), 'server.py');
  assert.equal(plan.environment.PATH, '/data/data/com.termux/files/usr/bin');
});

test('managed environment collisions are refused before launching a process', (t) => {
  const spec = fixture(t);
  for (const settings of [{ PORT: '1234' }, { PYTHONDONTWRITEBYTECODE: '' }]) {
    writeFileSync(spec.environmentFile, JSON.stringify(settings));
    assert.throws(() => resolvePythonReleaseLaunch(spec), /conflicts/);
  }
});

test('initialization and start use the same release foreground execution', async (t) => {
  const spec = fixture(t);
  const marker = path.join(spec.dataRoot, 'session.jsonl');
  const signal = new AbortController().signal;
  const result = await launchPythonRelease(
    { ...spec, phase: 'initialize' },
    marker,
    signal,
    async (plan, actualMarker, actualSignal) => {
      assert.equal(actualMarker, marker);
      assert.equal(actualSignal, signal);
      assert.equal(plan.args.at(-1), 'print("initialize")');
      return { code: 0, signal: null };
    },
  );
  assert.equal(result.code, 0);
});
