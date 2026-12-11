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

test('concurrent imports cannot overwrite a reviewed candidate', async (t) => {
  const { workflow, input, calls } = fixture(t);
  const project = await workflow.create('Python fixture');
  const results = await Promise.allSettled([
    workflow.stage(project.id, input),
    workflow.stage(project.id, input),
  ]);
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
