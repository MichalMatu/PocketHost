import assert from 'node:assert/strict';
import test from 'node:test';
import {
  reviewPythonSourceSelection,
  suggestPythonSourcePlan,
} from '../../src/shared/python-source-plan.ts';

test('suggests a root Python server and requirements without inventing a frontend', () => {
  const plan = suggestPythonSourcePlan(['server.py', 'requirements.txt', 'index.html']);
  assert.deepEqual(plan, {
    entrypoints: ['server.py'],
    entrypoint: 'server.py',
    requirementsFiles: ['requirements.txt'],
    requirementsFile: 'requirements.txt',
    frontend: null,
    issues: [],
  });
});

test('suggests Python backend dependencies and a separate frontend build candidate', () => {
  const plan = suggestPythonSourcePlan([
    'server.py',
    'backend/requirements.txt',
    'backend/pyproject.toml',
    'frontend/package.json',
    'frontend/package-lock.json',
  ]);
  assert.equal(plan.entrypoint, 'server.py');
  assert.equal(plan.requirementsFile, 'backend/requirements.txt');
  assert.deepEqual(plan.frontend, { directory: 'frontend', npmLock: true });
  assert.deepEqual(plan.issues, []);
});

test('does not silently choose conflicting entrypoints or requirements', () => {
  const plan = suggestPythonSourcePlan([
    'server.py',
    'main.py',
    'requirements.txt',
    'backend/requirements.txt',
    'package.json',
  ]);
  assert.equal(plan.entrypoint, null);
  assert.equal(plan.requirementsFile, null);
  assert.deepEqual(plan.issues, [
    'entrypoint-review-required',
    'requirements-review-required',
    'root-package-review-required',
  ]);
});

test('requires review for unsupported or missing frontend lockfiles', () => {
  for (const locks of [
    [],
    ['frontend/pnpm-lock.yaml'],
    ['frontend/package-lock.json', 'frontend/yarn.lock'],
  ]) {
    const plan = suggestPythonSourcePlan([
      'server.py',
      'requirements.txt',
      'frontend/package.json',
      ...locks,
    ]);
    assert.equal(plan.frontend.npmLock, false);
    assert.deepEqual(plan.issues, ['frontend-lock-review-required']);
  }
});

test('recognizes Python metadata without inventing an entrypoint or requirements file', () => {
  const plan = suggestPythonSourcePlan(['pyproject.toml']);
  assert.equal(plan.entrypoint, null);
  assert.equal(plan.requirementsFile, null);
  assert.deepEqual(plan.issues, ['entrypoint-review-required', 'requirements-review-required']);
});

test('does not classify ordinary static and Node projects as Python', () => {
  assert.equal(suggestPythonSourcePlan(['index.html', 'package.json', 'server.mjs']), null);
  assert.equal(suggestPythonSourcePlan(['docs/server.py', '../requirements.txt']), null);
  assert.equal(suggestPythonSourcePlan([]), null);
});

test('keeps a Python server suggestion when root npm metadata also exists', () => {
  const plan = suggestPythonSourcePlan([
    'package.json',
    'pyproject.toml',
    'requirements.txt',
    'server.py',
  ]);
  assert.equal(plan.entrypoint, 'server.py');
  assert.equal(plan.requirementsFile, 'requirements.txt');
  assert.equal(plan.frontend, null);
  assert.deepEqual(plan.issues, ['root-package-review-required']);
});

test('recognizes private root npm tooling without treating it as a runtime dependency', () => {
  const plan = suggestPythonSourcePlan(
    ['server.py', 'requirements.txt', 'package.json'],
    {
      private: true,
      scripts: { 'lint:web': 'node scripts/lint.mjs', 'test:web': 'node --test' },
      devDependencies: { eslint: '9.39.4' },
    },
  );
  assert.equal(plan.entrypoint, 'server.py');
  assert.equal(plan.frontend, null);
  assert.deepEqual(plan.issues, []);
});

test('retains root npm review for build, start, dependencies or unfamiliar metadata', () => {
  const files = ['server.py', 'requirements.txt', 'package.json'];
  const base = {
    private: true,
    scripts: { test: 'node --test' },
    devDependencies: { eslint: '9.39.4' },
  };
  for (const manifest of [
    null,
    { ...base, private: false },
    { ...base, scripts: { build: 'vite build' } },
    { ...base, scripts: { start: 'node server.mjs' } },
    { ...base, dependencies: { express: '5.0.0' } },
    { ...base, main: 'server.js' },
    { ...base, scripts: { test: true } },
    { ...base, devDependencies: null },
  ]) {
    assert.deepEqual(suggestPythonSourcePlan(files, manifest).issues, [
      'root-package-review-required',
    ]);
  }
});

test('accepts explicit nonstandard entrypoint and dependency paths', () => {
  const selection = {
    entrypoint: 'src/launch.py',
    requirementsFile: 'deps/production.txt',
    frontendDirectory: 'web',
  };
  assert.deepEqual(
    reviewPythonSourceSelection(
      ['src/launch.py', 'deps/production.txt', 'web/package.json', 'web/package-lock.json'],
      selection,
    ),
    selection,
  );
});

test('accepts explicitly omitted requirements and frontend for a plain Python script', () => {
  const selection = {
    entrypoint: 'worker.py',
    requirementsFile: null,
    frontendDirectory: null,
  };
  assert.deepEqual(reviewPythonSourceSelection(['worker.py'], selection), selection);
  assert.throws(() => reviewPythonSourceSelection(['worker.py'], { entrypoint: 'worker.py' }));
});

test('requires selected files to be present and rejects paths outside the selected source', () => {
  for (const entrypoint of ['../run.py', '/run.py', 'src/../run.py', 'src\\run.py', 'run.js']) {
    assert.throws(() =>
      reviewPythonSourceSelection([entrypoint], {
        entrypoint,
        requirementsFile: null,
        frontendDirectory: null,
      }),
    );
  }
  assert.throws(() =>
    reviewPythonSourceSelection(['run.py'], {
      entrypoint: 'run.py',
      requirementsFile: 'missing.txt',
      frontendDirectory: null,
    }),
  );
});

test('accepts a root npm frontend only with its selected manifest and unambiguous lock', () => {
  const selection = { entrypoint: 'run.py', requirementsFile: null, frontendDirectory: '.' };
  const files = ['run.py', 'package.json', 'package-lock.json'];
  assert.deepEqual(reviewPythonSourceSelection(files, selection), selection);
  assert.throws(() => reviewPythonSourceSelection([...files, 'yarn.lock'], selection));
  assert.throws(() => reviewPythonSourceSelection(['run.py', 'package.json'], selection));
});
