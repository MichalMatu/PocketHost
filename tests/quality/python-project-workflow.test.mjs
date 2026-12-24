import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { PythonProjectHost } from '../../src/modules/host/python-project-host.ts';
import { PythonProjectRuntime } from '../../src/modules/host/python-project-runtime.ts';
import { PythonProjectWorkflow } from '../../src/modules/host/python-project-workflow.ts';

function fixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'python-workflow-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const projectRoot = path.join(root, 'projects');
  const projects = new PythonProjectHost(projectRoot);
  const runtime = new PythonProjectRuntime({
    projectRoot,
    serviceRoot: path.join(root, 'services'),
    logRoot: path.join(root, 'logs'),
    registerFile: path.join(root, 'registry.json'),
    container: 'pockethost-python-qa',
  });
  const calls = [];
  const account = {
    async previewPythonSource(repository, commit, directory) {
      calls.push('preview');
      return { repository, commit, directory, plan: null };
    },
    async readPythonSource(repository, commit, directory) {
      calls.push('read');
      return { repository, commit, directory, files: { 'server.py': Buffer.from('print(1)') } };
    },
  };
  const workflow = new PythonProjectWorkflow(projects, runtime, 'pockethost-python-qa', account);
  const input = {
    repository: 'owner/repo',
    commit: 'a'.repeat(40),
    directory: '',
    expectedCandidate: null,
    runtime: {
      source: { entrypoint: 'server.py', requirementsFile: null, frontendDirectory: null },
      profile: 'debian12-arm64',
      guestPackages: [],
      entrypointArgs: [],
      initializationArgs: null,
    },
    http: { hostEnvironment: 'HOST', portEnvironment: 'PORT', readinessPath: '/health' },
    data: { layout: 'environment', bindings: [] },
    frontend: null,
    environment: { APP_SETTING: 'fixture-private-value' },
  };
  return { workflow, projects, runtime, input, account, calls };
}

test('reviewed pinned import joins catalog and source store without returning private bytes', async (t) => {
  const { workflow, input, calls } = fixture(t);
  const project = await workflow.create('Python fixture');
  await workflow.preview(input);
  const staged = await workflow.stage(project.id, input);
  assert.match(staged.candidateRelease, /^r-[a-f0-9]{32}$/);
  const list = await workflow.list();
  assert.equal(list[0].candidateRelease, staged.candidateRelease);
  assert.equal(list[0].state, 'not-provisioned');
  assert.equal(JSON.stringify(list).includes('fixture-private-value'), false);
  assert.equal(JSON.stringify(staged).includes('server.py'), false);
  assert.deepEqual(calls, ['preview', 'read']);
  await assert.rejects(workflow.stage(project.id, input), /candidate changed/);
  assert.deepEqual(calls, ['preview', 'read']);
});

test('refuses mismatched import identity before publishing a candidate', async (t) => {
  const { workflow, projects, input, account } = fixture(t);
  const project = await workflow.create('Python fixture');
  account.readPythonSource = async () => ({ ...input, commit: 'b'.repeat(40), files: {} });
  await assert.rejects(workflow.stage(project.id, input), /source selection changed/);
  assert.equal(projects.inspect(project.id).candidateRelease, null);
});

test('concurrent imports cannot overwrite a reviewed candidate and unrelated mutations are not blocked', async (t) => {
  const { workflow, input, calls, account } = fixture(t);
  const project = await workflow.create('Python fixture');
  let entered, release;
  const started = new Promise((resolve) => (entered = resolve));
  const wait = new Promise((resolve) => (release = resolve));
  const original = account.readPythonSource.bind(account);
  account.readPythonSource = async (...args) => {
    entered();
    await wait;
    return original(...args);
  };
  const first = workflow.stage(project.id, input);
  await started;
  const second = workflow.stage(project.id, input);
  const resultsPending = Promise.allSettled([first, second]);
  let timer;
  try {
    const unrelated = await Promise.race([
      workflow.create('A5 independent fixture'),
      new Promise(
        (_, reject) =>
          (timer = setTimeout(() => reject(Error('independent mutation blocked')), 2500)),
      ),
    ]);
    assert.notEqual(unrelated.id, project.id);
  } finally {
    clearTimeout(timer);
    release();
  }
  const results = await resultsPending;
  assert.equal(results[0].status, 'fulfilled');
  assert.equal(results[1].status, 'rejected');
  assert.deepEqual(calls, ['read']);
});

test('lifecycle refuses stale release and absent approval before effects', async (t) => {
  const { workflow, runtime, input } = fixture(t);
  const project = await workflow.create('Python fixture');
  const staged = await workflow.stage(project.id, input);
  const release = staged.candidateRelease;
  await assert.rejects(workflow.lifecycle(project.id, 'start', release, true), /selection changed/);
  const original = runtime.status.bind(runtime);
  runtime.status = async (id) => ({
    ...(await original(id)),
    state: 'stopped',
    activeRelease: release,
  });
  runtime.start = async () => assert.fail('Unexpected lifecycle effect');
  await assert.rejects(workflow.lifecycle(project.id, 'start', release, false), /reviewed/);
});

test('only explicit recovery or stop can dispatch on unknown runtime with exact release', async (t) => {
  const { workflow, runtime, input } = fixture(t);
  const project = await workflow.create('Recovery fixture');
  const staged = await workflow.stage(project.id, input);
  const release = staged.candidateRelease;
  const original = runtime.status.bind(runtime);
  runtime.status = async (id) => ({
    ...(await original(id)),
    state: 'unknown',
    activeRelease: release,
  });
  const calls = [];
  runtime.recoverAndStart = async (...args) => {
    calls.push(args);
    return { state: 'running' };
  };
  await assert.rejects(workflow.lifecycle(project.id, 'start', release, true), /selection changed/);
  await assert.rejects(
    workflow.lifecycle(project.id, 'recover-start', 'r-' + '0'.repeat(32), true),
    /selection changed/,
  );
  await assert.rejects(workflow.lifecycle(project.id, 'recover-start', release, false), /reviewed/);
  assert.equal(
    (await workflow.lifecycle(project.id, 'recover-start', release, true)).state,
    'running',
  );
  assert.deepEqual(calls, [[project.id, release, true]]);
  runtime.stop = async (...args) => {
    calls.push(args);
    throw new Error('identity unverified');
  };
  await assert.rejects(
    workflow.lifecycle(project.id, 'stop', release, true),
    /identity unverified/,
  );
  assert.deepEqual(calls, [
    [project.id, release, true],
    [project.id, true],
  ]);
});

test('native Python workflow consumes a verified disk artifact once and never falls back or starts', async (t) => {
  const { workflow, projects, input, account, calls, runtime } = fixture(t);
  const { withSourceArtifactScratch, withStagedSourceArtifact } =
    await import('../../src/modules/host/hosting-source-artifact.ts');
  const { existsSync } = await import('node:fs');
  const project = await workflow.create('Artifact workflow fixture');
  const old = await workflow.stage(project.id, input);
  const scratch = [];
  const files = [Buffer.from('print(2)'), Buffer.alloc(2 * 1024 * 1024, 65), Buffer.alloc(0)];
  const entries = ['server.py', 'assets/large.bin', 'assets/empty.txt'].map((name, index) => ({
    name,
    relative: 'file-' + index,
  }));
  const descriptors = entries.map((entry, index) => ({
    relative: entry.relative,
    bytes: files[index].length,
  }));
  let mismatch = false,
    fail = false;
  account.readPythonSource = async () => assert.fail('Unexpected legacy fallback');
  runtime.start = async () => assert.fail('Unexpected Start');
  account.withPythonSourceArtifact = async (repository, commit, directory, consume) => {
    calls.push('artifact');
    if (fail) throw new Error('Acquisition failed');
    return withSourceArtifactScratch('python', (root) => {
      scratch.push(root);
      return withStagedSourceArtifact(
        root,
        descriptors,
        {
          maxFiles: 2048,
          maxFileBytes: 8 * 1024 * 1024,
          maxTotalBytes: 64 * 1024 * 1024,
          maxPathBytes: 32,
          maxDepth: 1,
        },
        (entry) => [files[descriptors.findIndex((d) => d.relative === entry.relative)]],
        (artifact) =>
          consume({
            repository,
            commit: mismatch ? 'b'.repeat(40) : commit,
            directory,
            artifact,
            entries,
          }),
      );
    });
  };
  await assert.rejects(workflow.stage(project.id, input), /candidate changed/);
  assert.deepEqual(calls, ['read']);
  const update = { ...input, expectedCandidate: old.candidateRelease };
  mismatch = true;
  await assert.rejects(workflow.stage(project.id, update), /source selection changed/);
  assert.equal(projects.inspect(project.id).candidateRelease, old.candidateRelease);
  mismatch = false;
  fail = true;
  await assert.rejects(workflow.stage(project.id, update), /Acquisition failed/);
  assert.equal(projects.inspect(project.id).candidateRelease, old.candidateRelease);
  fail = false;
  const staged = await workflow.stage(project.id, update);
  assert.notEqual(staged.candidateRelease, old.candidateRelease);
  assert.equal(
    projects.inspectRelease(project.id, staged.candidateRelease, 'pockethost-python-qa')
      .preparation,
    'not-prepared',
  );
  assert.equal(
    projects.inspectRelease(project.id, old.candidateRelease, 'pockethost-python-qa').preparation,
    'not-prepared',
  );
  assert.equal((await workflow.list())[0].state, 'not-provisioned');
  assert.equal(JSON.stringify(staged).includes('server.py'), false);
  assert.ok(scratch.every((root) => !existsSync(root)));
  assert.deepEqual(calls, ['read', 'artifact', 'artifact', 'artifact']);
});

test('stale Python acquisition refuses commit and preserves releases; failed reads release admission', async (t) => {
  const { workflow, projects, input, account } = fixture(t);
  const project = await workflow.create('A5 stale fixture');
  const old = await workflow.stage(project.id, input);
  let entered, release;
  const started = new Promise((resolve) => (entered = resolve));
  const wait = new Promise((resolve) => (release = resolve));
  const original = account.readPythonSource.bind(account);
  account.readPythonSource = async (...args) => {
    entered();
    await wait;
    return original(...args);
  };
  const pending = assert.rejects(
    workflow.stage(project.id, { ...input, expectedCandidate: old.candidateRelease }),
    /candidate changed/,
  );
  await started;
  let newer;
  try {
    newer = projects.stage(project.id, old.candidateRelease, {
      ...input,
      files: { 'server.py': Buffer.from('print(3)') },
    });
  } finally {
    release();
  }
  await pending;
  assert.equal(projects.inspect(project.id).candidateRelease, newer.candidateRelease);
  assert.deepEqual(
    new Set(projects.releaseIds(project.id)),
    new Set([old.candidateRelease, newer.candidateRelease]),
  );
  account.readPythonSource = async () => {
    throw Error('fixture acquisition interrupted');
  };
  await assert.rejects(
    workflow.stage(project.id, { ...input, expectedCandidate: newer.candidateRelease }),
    /interrupted/,
  );
  assert.equal(projects.inspect(project.id).candidateRelease, newer.candidateRelease);
  account.readPythonSource = original;
  const next = await workflow.stage(project.id, {
    ...input,
    expectedCandidate: newer.candidateRelease,
  });
  assert.notEqual(next.candidateRelease, newer.candidateRelease);
});
