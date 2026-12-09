import assert from 'node:assert/strict';
import test from 'node:test';
import { suggestPythonSourcePlan } from '../../src/shared/python-source-plan.ts';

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
