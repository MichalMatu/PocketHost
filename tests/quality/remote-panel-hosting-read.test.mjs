import assert from 'node:assert/strict';
import test from 'node:test';
import { RemoteHostingPublicationRefusal, bindRemoteHostingReader, remoteHostingMutation, remoteHostingRead } from '../../src/modules/host/remote-panel-hosting-read.ts';

test('remote hosting reads reuse registered node and python state; missing bindings stay closed', async t => {
  const name = kind => '/api/v1/' + kind + '-projects';
  const nodeId = 'node-' + 'a'.repeat(32);
  const pyId = 'python-' + 'b'.repeat(32);
  assert.equal(remoteHostingRead('GET', name('node')), null);
  const seen = [];
  const node = { list: () => [{ id: nodeId }], detail: id => ({ id }), runtime: id => ({ runtime: { id }, executionEnabled: false }) };
  const python = { list: async () => [{ id: pyId }], detail: async id => { seen.push(id); return { id }; } };
  const unbindNode = bindRemoteHostingReader('node', node);
  const unbindPython = bindRemoteHostingReader('python', python);
  t.after(() => { unbindNode(); unbindPython(); });
  assert.deepEqual(await remoteHostingRead('GET', name('node'))(), { projects: [{ id: nodeId }], accessMode: 'protected' });
  assert.deepEqual(await remoteHostingRead('GET', name('python') + '/' + pyId)(), { project: { id: pyId } });
  assert.deepEqual(seen, [pyId]);
  assert.deepEqual(await remoteHostingRead('HEAD', name('node') + '/' + nodeId + '/runtime')(), { runtime: { id: nodeId }, executionEnabled: false });
  assert.deepEqual(await remoteHostingRead('GET', name('node') + '/owner-session')(), { configured: true, authorized: true, mode: 'protected' });
  assert.equal(remoteHostingRead('POST', name('node') + '/' + nodeId + '/start'), null);
  assert.equal(remoteHostingRead('GET', name('node') + '/backup/snapshots'), null);
  assert.equal(remoteHostingRead('GET', name('python') + '/' + nodeId), null);
  unbindNode();
  assert.equal(remoteHostingRead('GET', name('node')), null);
});

test('existing lifecycle callback requires the exact route, method and intent before providing a dispatch', async t => {
  const { remoteHostingMutation } = await import('../../src/modules/host/remote-panel-hosting-read.ts');
  const id = 'node-' + 'd'.repeat(32);
  const url = '/api/v1/node-projects/' + id + '/stop';
  const actions = [];
  const detach = bindRemoteHostingReader('node', {
    list: () => [], detail: () => null,
    lifecycle: async (_req, projectId, operation) => { actions.push([projectId, operation]); return { ok: true }; },
  });
  t.after(detach);
  const request = (method, target, intent) => ({ method, url: target, headers: { 'x-pockethost-intent': intent } });
  assert.equal(remoteHostingMutation(request('POST', url, 'owned-python-project')), null);
  assert.equal(remoteHostingMutation(request('POST', url + '?force=1', 'owned-node-project')), null);
  assert.equal(remoteHostingMutation(request('POST', url.replace('/stop','/restart'), 'owned-node-project')), null);
  assert.equal(remoteHostingMutation(request('GET', url, 'owned-node-project')), null);
  const mutate = remoteHostingMutation(request('POST', url, 'owned-node-project'));
  assert.ok(mutate);
  assert.deepEqual(actions, []);
  assert.deepEqual(await mutate(), { ok: true });
  assert.deepEqual(actions, [[id,'stop']]);
});


test('shared publication refusal preserves the established typed reason', () => {
  for (const code of ['node-publication-blocks-runtime','python-publication-blocks-runtime']) {
    const refusal = new RemoteHostingPublicationRefusal(code);
    assert.ok(refusal instanceof Error);
    assert.equal(refusal.code, code);
  }
});

test('native readback reuses the bounded plan, ready status and release metadata methods', async t => {
  const nodeId = 'node-' + 'd'.repeat(32);
  const pyId = 'python-' + 'e'.repeat(32);
  const node = bindRemoteHostingReader('node', {
    list: () => [], detail: () => null,
    plan: async id => ({ plan: { id } }),
    health: async id => ({ health: { id, ready: true } }),
    releases: id => ({ releases: [{ id }] }),
  });
  const python = bindRemoteHostingReader('python', {
    list: () => [], detail: () => null, health: id => ({ health: { id, ready: true } }),
  });
  t.after(() => { node(); python(); });
  const n = '/api/v1/node-projects/' + nodeId;
  const p = '/api/v1/python-projects/' + pyId;
  assert.deepEqual(await remoteHostingRead('GET', n + '/plan')(), { plan: { id: nodeId } });
  assert.deepEqual(await remoteHostingRead('GET', n + '/releases')(), { releases: [{ id: nodeId }] });
  assert.deepEqual(await remoteHostingRead('GET', p + '/health')(), { health: { id: pyId, ready: true } });
  assert.equal(remoteHostingRead('GET', n + '/releases/source'), null);
  assert.equal(remoteHostingRead('GET', p + '/plan'), null);
  assert.equal(remoteHostingRead('POST', n + '/health'), null);
});

test('creation dispatch fails closed unless the exact mutation intent and native callback are present', async () => {
  const url = '/api/v1/node-projects/';
  const request = intent => ({ method: 'POST', url, headers: { 'x-pockethost-intent': intent } });
  const reader = { list: () => [], detail: () => null };
  const withoutCreate = bindRemoteHostingReader('node', reader);
  try {
    assert.equal(remoteHostingMutation(request('owned-node-project')), null);
  } finally { withoutCreate(); }
  const calls = [];
  const unbind = bindRemoteHostingReader('node', {
    ...reader, create: async req => { calls.push(req); return { project: { name: 'fixture' } }; },
  });
  try {
    assert.equal(remoteHostingMutation(request(undefined)), null);
    assert.equal(remoteHostingMutation(request('owned-python-project')), null);
    const exact = request('owned-node-project');
    const dispatch = remoteHostingMutation(exact);
  assert.equal(dispatch?.successStatus, 201);
    assert.equal(typeof dispatch, 'function');
    assert.deepEqual(calls, []);
    assert.deepEqual(await dispatch(), { project: { name: 'fixture' } });
    assert.deepEqual(calls, [exact]);
  } finally { unbind(); }
});
