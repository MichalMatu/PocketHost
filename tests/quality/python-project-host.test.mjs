import { HOSTING_INSTALLED_LIMIT } from '../../src/shared/hosting-capacity.ts';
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

test('expanded installed catalog independent of runtime', (t) => {
  const { host } = fixture(t);
  for (let i = 1; i < HOSTING_INSTALLED_LIMIT; i++) host.create('Python draft ' + i);
  assert.equal(host.list().length, 64);
  assert(host.list().every((project) => project.candidateRelease === null));
  assert.throws(() => host.create('Overflow'), /project limit reached/);
});

test('Python disk artifact uses the existing schema-1 release and preserves prior source and data on refusal', async (t) => {
  const { root, host, project, input } = fixture(t);
  const { withSourceArtifactScratch, withStagedSourceArtifact } =
    await import('../../src/modules/host/hosting-source-artifact.ts');
  const { readFileSync, readdirSync, existsSync } = await import('node:fs');
  const { createHash } = await import('node:crypto');
  const { files, ...settings } = input;
  const first = host.stage(project.id, null, input);
  const releases = path.join(root, project.id, 'releases');
  const data = path.join(root, project.id, 'data');
  mkdirSync(data, { mode: 0o700, recursive: true });
  writeFileSync(path.join(data, 'retained.txt'), 'retained fixture', { mode: 0o600 });
  const proofName = '.pockethost-python-source.json';
  const previousProof = readFileSync(path.join(releases, first.candidateRelease, proofName));
  const sources = {
    ...files,
    'assets/large.bin': Buffer.alloc(8 * 1024 * 1024, 73),
    'assets/empty.txt': Buffer.alloc(0),
  };
  const payloads = Object.entries(sources);
  const entries = payloads.map((_, index) => ({
    name: payloads[index][0],
    relative: 'file-' + index,
  }));
  const descriptors = entries.map((entry, index) => ({
    relative: entry.relative,
    bytes: payloads[index][1].length,
  }));
  const scratch = [];
  const stage = (consume) =>
    withSourceArtifactScratch('python', (dir) => {
      scratch.push(dir);
      return withStagedSourceArtifact(
        dir,
        descriptors,
        {
          maxFiles: 2048,
          maxFileBytes: 8 * 1024 * 1024,
          maxTotalBytes: 64 * 1024 * 1024,
          maxPathBytes: 32,
          maxDepth: 1,
        },
        (entry) => [payloads[descriptors.findIndex((d) => d.relative === entry.relative)][1]],
        (artifact) => consume({ artifact, entries }),
      );
    });
  const retained = () => {
    assert.deepEqual(readdirSync(releases), [first.candidateRelease]);
    assert.equal(host.inspect(project.id).candidateRelease, first.candidateRelease);
    assert.deepEqual(
      readFileSync(path.join(releases, first.candidateRelease, proofName)),
      previousProof,
    );
    assert.equal(readFileSync(path.join(data, 'retained.txt'), 'utf8'), 'retained fixture');
  };
  await stage((source) => {
    assert.throws(
      () => host.stage(project.id, null, { ...settings, ...source }),
      /candidate changed/,
    );
    retained();
    assert.throws(
      () =>
        host.stage(project.id, first.candidateRelease, {
          ...settings,
          ...source,
          entries: [source.entries[0], source.entries[0], ...source.entries.slice(2)],
        }),
      /inventory mismatch/,
    );
    retained();
    assert.throws(
      () =>
        host.stage(project.id, first.candidateRelease, {
          ...settings,
          ...source,
          entries: [{ ...source.entries[0], name: '../foreign.py' }, ...source.entries.slice(1)],
        }),
      /Unsupported Python source file/,
    );
    retained();
    const large = entries.find((entry) => entry.name === 'assets/large.bin');
    writeFileSync(
      path.join(source.artifact.directory, large.relative),
      Buffer.alloc(sources['assets/large.bin'].length, 74),
    );
    assert.throws(
      () => host.stage(project.id, first.candidateRelease, { ...settings, ...source }),
      /Attested source/,
    );
    retained();
  });
  const next = await stage((source) =>
    host.stage(project.id, first.candidateRelease, { ...settings, ...source }),
  );
  assert.match(next.candidateRelease, /^r-[a-f0-9]{32}$/);
  assert.notEqual(next.candidateRelease, first.candidateRelease);
  assert.equal(host.inspect(project.id).candidateRelease, next.candidateRelease);
  assert.equal(
    host.inspectRelease(project.id, next.candidateRelease, 'pockethost-python-qa').preparation,
    'not-prepared',
  );
  assert.equal(
    host.inspectRelease(project.id, first.candidateRelease, 'pockethost-python-qa').preparation,
    'not-prepared',
  );
  const second = path.join(releases, next.candidateRelease);
  const proof = JSON.parse(readFileSync(path.join(second, proofName), 'utf8'));
  assert.equal(proof.schema, 1);
  assert.equal(proof.commit, settings.commit);
  for (const [name, bytes] of payloads) {
    assert.deepEqual(readFileSync(path.join(second, 'source', name)), bytes);
    assert.equal(proof.files[name], createHash('sha256').update(bytes).digest('hex'));
  }
  assert.deepEqual(
    readFileSync(path.join(releases, first.candidateRelease, proofName)),
    previousProof,
  );
  assert.equal(readFileSync(path.join(data, 'retained.txt'), 'utf8'), 'retained fixture');
  assert.equal(readdirSync(releases).length, 2);
  assert.ok(scratch.every((dir) => !existsSync(dir)));
});
