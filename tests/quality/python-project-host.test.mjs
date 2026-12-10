import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { PythonProjectHost } from '../../src/modules/host/python-project-host.ts';

function fixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'python-project-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const host = new PythonProjectHost(root);
  const project = host.create('Python fixture');
  const input = {
    repository: 'owner/repo',
    commit: 'a'.repeat(40),
    directory: '',
    files: {
      'server.py': Buffer.from('print("fixture")'),
      'requirements.txt': Buffer.from(''),
      'core/app.py': Buffer.from(''),
    },
    runtime: {
      source: {
        entrypoint: 'server.py',
        requirementsFile: 'requirements.txt',
        frontendDirectory: null,
      },
      profile: 'debian12-arm64',
      guestPackages: [],
      entrypointArgs: [],
      initializationArgs: null,
    },
    http: { hostEnvironment: 'HOST', portEnvironment: 'PORT', readinessPath: '/health' },
    data: { layout: 'environment', bindings: [] },
    frontend: null,
    environment: { APP_TOKEN: 'synthetic-only' },
  };
  return { root, host, project, input };
}

test('creates an owned catalog and stages a reviewed pinned release without exposing settings', (t) => {
  const { host, project, input } = fixture(t);
  const staged = host.stage(project.id, null, input);
  assert.match(staged.candidateRelease, /^r-[a-f0-9]{32}$/);
  assert.equal(staged.kind, 'python');
  assert.equal(host.list().length, 1);
  assert.deepEqual(host.releaseIds(project.id), [staged.candidateRelease]);
  const details = host.inspectRelease(project.id, staged.candidateRelease, 'pockethost-python-qa');
  assert.equal(details.preparation, 'not-prepared');
  assert.equal(details.commit, input.commit);
  assert.deepEqual(details.files, ['core/app.py', 'requirements.txt', 'server.py']);
  assert.deepEqual(details.data, input.data);
  assert.equal(JSON.stringify(details).includes('synthetic-only'), false);
  assert.equal(JSON.stringify(details).includes('environmentDigest'), false);
  assert.equal(JSON.stringify(host.list()).includes('synthetic-only'), false);
  assert.throws(() => host.stage(project.id, null, input), /candidate changed/);
  assert.throws(() =>
    host.launchSpec(project.id, staged.candidateRelease, 19400, 'pockethost-python-qa'),
  );
});

test('rejects source traversal, symlink-like path conflicts and persistent data in source', (t) => {
  const { host, project, input } = fixture(t);
  for (const name of ['../foreign.py', '.env', 'state.sqlite3', 'core']) {
    assert.throws(() =>
      host.stage(project.id, null, {
        ...input,
        files: { ...input.files, [name]: Buffer.from('x') },
      }),
    );
  }
  assert.equal(host.inspect(project.id).candidateRelease, null);
});

test('launch admission reattests source and private settings before checking preparation', (t) => {
  const { root, host, project, input } = fixture(t);
  const staged = host.stage(project.id, null, input);
  const release = path.join(root, project.id, 'releases', staged.candidateRelease);
  writeFileSync(path.join(release, 'source/server.py'), 'changed');
  assert.throws(
    () => host.launchSpec(project.id, staged.candidateRelease, 19400, 'pockethost-python-qa'),
    /source changed/,
  );
  writeFileSync(path.join(release, 'source/server.py'), input.files['server.py']);
  writeFileSync(path.join(release, 'environment.json'), '{}');
  assert.throws(
    () => host.launchSpec(project.id, staged.candidateRelease, 19400, 'pockethost-python-qa'),
    /settings changed/,
  );
});

test('prepared release spec is derived from owned paths and verified requirements', (t) => {
  const { root, host, project, input } = fixture(t);
  const staged = host.stage(project.id, null, input);
  const release = path.join(root, project.id, 'releases', staged.candidateRelease);
  mkdirSync(path.join(release, 'venv'), { mode: 0o700 });
  assert.equal(
    host.inspectRelease(project.id, staged.candidateRelease, 'pockethost-python-qa').preparation,
    'unknown',
  );
  mkdirSync(path.join(release, 'venv/bin'), { mode: 0o700 });
  writeFileSync(path.join(release, 'venv/bin/python'), 'fixture', { mode: 0o700 });
  writeFileSync(
    path.join(release, '.python-venv-prepared.json'),
    JSON.stringify({
      profile: 'debian12-arm64',
      requirementsSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    }),
    { mode: 0o600 },
  );
  const spec = host.launchSpec(project.id, staged.candidateRelease, 19400, 'pockethost-python-qa');
  assert.equal(spec.dataRoot, path.join(root, project.id, 'data'));
  assert.equal(spec.sourceRoot, path.join(release, 'source'));
  assert.equal(spec.port, 19400);
  assert.equal(
    host.inspectRelease(project.id, staged.candidateRelease, 'pockethost-python-qa').preparation,
    'prepared',
  );
  assert.deepEqual(spec.sourceEntries, ['core', 'requirements.txt', 'server.py']);
});

test('a frontend receipt without its artifact cannot qualify a release', (t) => {
  const { root, host, project, input } = fixture(t);
  const staged = host.stage(project.id, null, {
    ...input,
    files: {
      ...input.files,
      'web/package.json': Buffer.from('{}'),
      'web/package-lock.json': Buffer.from('{}'),
    },
    runtime: {
      ...input.runtime,
      source: { ...input.runtime.source, frontendDirectory: 'web' },
    },
    frontend: { reviewedBuildScript: 'vite build', reviewedCommands: { vite: 'vite' } },
  });
  const folder = path.join(root, project.id, 'releases', staged.candidateRelease);
  writeFileSync(path.join(folder, '.python-frontend-prepared.json'), '{}', { mode: 0o600 });
  assert.throws(
    () => host.inspectRelease(project.id, staged.candidateRelease, 'pockethost-python-qa'),
    /frontend artifact missing/,
  );
  assert.throws(
    () => host.launchSpec(project.id, staged.candidateRelease, 19400, 'pockethost-python-qa'),
    /frontend artifact missing/,
  );
});
