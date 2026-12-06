import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { GitHubAccountHost } from '../../src/modules/host/github-account.ts';

const token = 'github_pat_fixture_not_a_real_credential_123456';
const commit = 'a'.repeat(40);
function fixture(t) {
  const parent = mkdtempSync(path.join(os.tmpdir(), 'github-account-'));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const root = path.join(parent, 'private');
  const calls = [];
  let refuse = false;
  const host = new GitHubAccountHost(root, async (url, options) => {
    assert.equal(url.origin, 'https://api.github.com');
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'Bearer ' + token);
    calls.push(url.pathname);
    if (refuse) return new Response('{}', { status: 403 });
    if (url.pathname === '/user') return Response.json({ login: 'fixture' });
    if (url.pathname === '/user/repos')
      return Response.json([{ full_name: 'fixture/private', private: true, secret: token }]);
    if (url.pathname === '/repos/fixture/private/branches')
      return Response.json([{ name: 'feature/ops', commit: { sha: commit } }]);
    assert.equal(url.pathname, '/repos/fixture/private/contents/ops');
    assert.equal(url.searchParams.get('ref'), commit);
    return Response.json([
      { name: 'src', type: 'dir', path: 'ops/src' },
      { name: 'package.json', type: 'file', path: 'ops/package.json' },
      { name: '.env.example', type: 'file', path: 'ops/.env.example' },
      { name: '.env', type: 'file', path: 'ops/.env' },
    ]);
  });
  return { host, calls, root, refuse: () => (refuse = true) };
}

test('GitHub connection is explicit, private, persistent and reads pinned directories', async (t) => {
  const { host, calls, root } = fixture(t);
  assert.deepEqual(host.status(), { configured: false, login: null });
  assert.equal(calls.length, 0);
  const connected = await host.connect(token);
  assert.deepEqual(connected.repositories, [{ name: 'fixture/private', private: true }]);
  assert.equal(JSON.stringify(connected).includes(token), false);
  assert.equal(statSync(path.join(root, 'github-account.json')).mode & 0o777, 0o600);
  const reopened = new GitHubAccountHost(root, async () => assert.fail('Unexpected remote read'));
  assert.deepEqual(reopened.status(), { configured: true, login: 'fixture' });
  assert.deepEqual((await host.branches('fixture/private')).branches, [
    { name: 'feature/ops', commit },
  ]);
  assert.deepEqual(await host.directory('fixture/private', commit, 'ops'), {
    commit,
    directory: 'ops',
    directories: ['ops/src'],
    markers: ['.env.example', 'package.json'],
  });
  assert.equal(host.disconnect().configured, false);
});

test('GitHub invalid paths, wrong token format and remote refusal do not change saved connection', async (t) => {
  const { host, calls, refuse } = fixture(t);
  await assert.rejects(host.connect('bad'));
  assert.equal(calls.length, 0);
  await host.connect(token);
  const before = calls.length;
  await assert.rejects(host.branches('https://other.invalid/private'));
  await assert.rejects(host.directory('fixture/private', commit, '../ops'));
  await assert.rejects(host.directory('fixture/private', 'main', 'ops'));
  assert.equal(calls.length, before);
  refuse();
  await assert.rejects(host.inspect());
  assert.deepEqual(host.status(), { configured: true, login: 'fixture' });
});
