import assert from 'node:assert/strict';
import test from 'node:test';
import {
  reviewPythonHttpSelection,
  reviewPythonRuntimeSelection,
} from '../../src/shared/python-runtime-selection.ts';

const files = [
  'server.py',
  'requirements.txt',
  'frontend/package.json',
  'frontend/package-lock.json',
];
const base = {
  source: {
    entrypoint: 'server.py',
    requirementsFile: 'requirements.txt',
    frontendDirectory: null,
  },
  profile: 'debian12-arm64',
  guestPackages: [],
  entrypointArgs: [],
  initializationArgs: null,
};

test('accepts explicit Debian selection and reviewed frontend', () => {
  const selection = { ...base, source: { ...base.source, frontendDirectory: 'frontend' } };
  assert.deepEqual(reviewPythonRuntimeSelection(files, selection), selection);
});

test('accepts project-specific Debian packages and explicit Python initialization argv', () => {
  const selection = {
    ...base,
    guestPackages: ['libxcb1', 'libgl1', 'libglib2.0-0'],
    initializationArgs: ['-c', 'print("initialize")'],
    entrypointArgs: ['--mode', 'local'],
  };
  assert.deepEqual(reviewPythonRuntimeSelection(files, selection), selection);
});

test('native selection requires no Debian packages and no implicit initialization', () => {
  const selection = { ...base, profile: 'termux-native' };
  assert.deepEqual(reviewPythonRuntimeSelection(files, selection), selection);
  assert.throws(() =>
    reviewPythonRuntimeSelection(files, { ...selection, guestPackages: ['libgl1'] }),
  );
});

test('rejects unknown profiles, package options and duplicate guest packages', () => {
  for (const patch of [
    { profile: 'latest' },
    { guestPackages: ['--upgrade'] },
    { guestPackages: ['libgl1=latest'] },
    { guestPackages: ['libgl1', 'libgl1'] },
    { guestPackages: ['libgl1; true'] },
  ]) {
    assert.throws(() => reviewPythonRuntimeSelection(files, { ...base, ...patch }));
  }
});

test('requires explicit argument lists and selected source files', () => {
  for (const patch of [
    { initializationArgs: [] },
    { initializationArgs: undefined },
    { entrypointArgs: 'server.py' },
    { entrypointArgs: ['bad\nargument'] },
    { source: { ...base.source, entrypoint: 'missing.py' } },
  ]) {
    assert.throws(() => reviewPythonRuntimeSelection(files, { ...base, ...patch }));
  }
});

test('accepts both real HTTP mappings without choosing an interpreter', () => {
  for (const selection of [
    {
      hostEnvironment: 'PHOTOMAP_SERVER_HOST',
      portEnvironment: 'PHOTOMAP_SERVER_PORT',
      readinessPath: '/health',
    },
    {
      hostEnvironment: 'WRECKSCANNER_HOST',
      portEnvironment: 'WRECKSCANNER_PORT',
      readinessPath: '/api/health/ready',
    },
  ]) {
    assert.deepEqual(reviewPythonHttpSelection(selection), selection);
  }
});

test('rejects nonlocal readiness paths and ambiguous environment names', () => {
  const http = { hostEnvironment: 'HOST', portEnvironment: 'PORT', readinessPath: '/' };
  assert.deepEqual(reviewPythonHttpSelection(http), http);
  for (const patch of [
    { readinessPath: '//example.com' },
    { readinessPath: 'http://example.com' },
    { readinessPath: '/../health' },
    { readinessPath: '/health?check=true' },
    { hostEnvironment: 'PORT' },
    { portEnvironment: 'bad-name' },
  ]) {
    assert.throws(() => reviewPythonHttpSelection({ ...http, ...patch }));
  }
});
