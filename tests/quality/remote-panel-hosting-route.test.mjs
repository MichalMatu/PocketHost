import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyRemoteHostingRoute as classify } from '../../src/modules/host/remote-panel-hosting-route.ts';

test('classifies existing catalog, account status and exact owned details for each runtime', () => {
  for (const kind of ['node', 'python']) {
    const path = '/api/v1/' + kind + '-projects';
    const projectId = kind + '-' + 'a'.repeat(32);
    for (const method of ['GET', 'HEAD']) {
      assert.deepEqual(classify(method, path), { kind, operation: 'catalog' });
      assert.deepEqual(classify(method, path + '/owner-session'), { kind, operation: 'owner-session' });
      assert.deepEqual(classify(method, path + '/' + projectId), { kind, operation: 'detail', projectId });
    }
  }
  const projectId = 'node-' + 'b'.repeat(32);
  assert.deepEqual(classify('GET', '/api/v1/node-projects/' + projectId + '/runtime'), { kind: 'node', operation: 'runtime', projectId });
});

test('scopes lifecycle operations to POST and the corresponding runtime intent', () => {
  for (const kind of ['node', 'python']) {
    const projectId = kind + '-' + 'f'.repeat(32);
    for (const operation of ['start', 'stop']) {
      const path = '/api/v1/' + kind + '-projects/' + projectId + '/' + operation;
      assert.deepEqual(classify('POST', path), { kind, operation, projectId, requiredIntent: 'owned-' + kind + '-project' });
      assert.equal(classify('GET', path), null);
    }
  }
});

test('refuses other operations, resource shapes and cross-runtime identifiers', () => {
  const n = '/api/v1/node-projects';
  const d = n + '/node-' + 'a'.repeat(32);
  for (const [method, target] of [
    ['POST', n], ['POST', d + '/restart'], ['GET', d + '/logs'], ['GET', d + '/source'],
    ['GET', d + '/publication'], ['POST', d + '/remove'], ['POST', d + '/rollback'],
    ['GET', n + '/backup/snapshots'], ['GET', n + '/owner-session/start'],
    ['GET', n + '/python-' + 'a'.repeat(32)], ['POST', d + '/stop?force=true'],
    ['HEAD', d + '\n'], ['GET', d + '/'], ['GET', d.replace('/node-', '/%6eode-')],
    ['GET', '/api/v1/python-projects/python-' + 'a'.repeat(32) + '/runtime'],
    ['PUT', d], ['DELETE', d],
  ]) assert.equal(classify(method, target), null, target);
});

test('matches the canonical Python page catalog URL without extending detail or lifecycle mutations', () => {
  const root = '/api/v1/python-projects';
  for (const method of ['GET', 'HEAD'])
    assert.deepEqual(classify(method, root + '/'), { kind: 'python', operation: 'catalog' });
  assert.equal(classify('POST', root), null);
  assert.equal(classify('GET', root + '//'), null);
  assert.equal(classify('GET', root + '/?x=1'), null);
  assert.equal(classify('POST', root + '/python-' + 'a'.repeat(32) + '/start/'), null);
  assert.equal(classify('GET', root + '/python-' + 'a'.repeat(32) + '/'), null);
});

test('only the exact native catalog-root POST is eligible for creation', () => {
  for (const kind of ['node', 'python']) {
    const root = '/api/v1/' + kind + '-projects';
    assert.deepEqual(classify('POST', root + '/'), {
      kind, operation: 'create', requiredIntent: 'owned-' + kind + '-project',
    });
    for (const target of [root, root + '//', root + '/?x=1', root + '/github/preview'])
      assert.equal(classify('POST', target), null);
    assert.equal(classify('PUT', root + '/'), null);
  }
});

test('admits only the owned Python release inventory and preserves Node inventory classification', () => {
  const python = 'python-' + 'a'.repeat(32);
  const node = 'node-' + 'b'.repeat(32);
  const release = 'r-' + 'c'.repeat(32);
  const path = '/api/v1/python-projects/' + python + '/releases';
  for (const method of ['GET', 'HEAD']) {
    assert.deepEqual(classify(method, path), { kind: 'python', operation: 'releases', projectId: python });
    assert.deepEqual(classify(method, '/api/v1/node-projects/' + node + '/releases'),
      { kind: 'node', operation: 'releases', projectId: node });
  }
  assert.equal(classify('POST', path), null);
  assert.equal(classify('DELETE', path), null);
  assert.equal(classify('GET', path + '/'), null);
  assert.equal(classify('GET', path + '/' + release), null);
  assert.equal(classify('POST', path + '/' + release + '/prune'), null);
  assert.equal(classify('GET', '/api/v1/python-projects/' + node + '/releases'), null);
});
