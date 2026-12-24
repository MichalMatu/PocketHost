import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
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
    if (url.pathname === '/repos/fixture/private')
      return Response.json({
        full_name: 'fixture/private',
        private: true,
        archived: false,
        disabled: false,
        permissions: { push: true },
      });
    if (url.pathname === '/repos/fixture/public')
      return Response.json({
        full_name: 'fixture/public',
        private: false,
        archived: false,
        disabled: false,
        permissions: { push: true },
      });
    if (url.pathname === '/repos/fixture/readonly')
      return Response.json({
        full_name: 'fixture/readonly',
        private: true,
        archived: false,
        disabled: false,
        permissions: { push: false },
      });
    if (url.pathname === '/repos/fixture/private/branches')
      return Response.json([{ name: 'feature/ops', commit: { sha: commit } }]);
    if (url.pathname === '/repos/fixture/private/contents/ops/package.json') {
      assert.equal(url.searchParams.get('ref'), commit);
      const bytes = Buffer.from(
        JSON.stringify({
          name: 'fixture-ops',
          packageManager: 'pnpm@11.0.0',
          dependencies: { fastify: '5.6.2' },
          scripts: { start: 'tsx src/server.ts' },
        }),
      );
      return Response.json({
        type: 'file',
        path: 'ops/package.json',
        encoding: 'base64',
        size: bytes.length,
        content: bytes.toString('base64'),
      });
    }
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

test('GitHub analyzes a pinned project before admission without executing its scripts', async (t) => {
  const { host, calls } = fixture(t);
  await host.connect(token);
  const result = await host.analyze('fixture/private', commit, 'ops');
  assert.equal(result.commit, commit);
  assert.equal(result.analysis.type, 'node');
  assert.equal(result.analysis.name, 'fixture-ops');
  assert.equal(result.analysis.packageManager, 'pnpm');
  assert.deepEqual(result.analysis.requirements, [
    { name: 'fastify', version: '5.6.2', kind: 'runtime' },
  ]);
  assert.deepEqual(result.analysis.blockers, [
    'npm-lockfile-required',
    'pockethost-entrypoint-required',
  ]);
  assert.equal(result.analysis.environmentExample, true);
  assert.equal(calls.at(-1), '/repos/fixture/private/contents/ops/package.json');
  assert.equal(JSON.stringify(result).includes(token), false);
});

test('authenticated Node preview keeps the stored credential on the host', async (t) => {
  const parent = mkdtempSync(path.join(os.tmpdir(), 'github-preview-'));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const tree = 'b'.repeat(40);
  const files = {
    'package.json': JSON.stringify({
      name: 'fixture-node',
      version: '1.0.0',
      scripts: { start: 'node server.mjs' },
    }),
    'package-lock.json': JSON.stringify({
      name: 'fixture-node',
      version: '1.0.0',
      lockfileVersion: 3,
      packages: { '': { name: 'fixture-node', version: '1.0.0' } },
    }),
    'server.mjs': 'console.log("fixture");',
  };
  const host = new GitHubAccountHost(path.join(parent, 'private'), async (url, init) => {
    assert.equal(url.origin, 'https://api.github.com');
    assert.equal(init.redirect, 'error');
    assert.equal(init.method, 'GET');
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer ' + token);
    if (url.pathname === '/user') return Response.json({ login: 'fixture' });
    if (url.pathname === '/user/repos')
      return Response.json([{ full_name: 'fixture/private', private: true }]);
    if (url.pathname.endsWith('/commits/' + commit))
      return Response.json({ sha: commit, commit: { tree: { sha: tree } } });
    if (url.pathname.endsWith('/git/trees/' + tree))
      return Response.json({
        truncated: false,
        tree: Object.keys(files).map((path) => ({ path, type: 'blob', mode: '100644' })),
      });
    const file = url.pathname.split('/contents/')[1];
    assert.ok(Object.hasOwn(files, file));
    assert.equal(url.searchParams.get('ref'), commit);
    return Response.json({
      type: 'file',
      name: file,
      path: file,
      encoding: 'base64',
      content: Buffer.from(files[file]).toString('base64'),
    });
  });
  await host.connect(token);
  const preview = await host.previewNodeSource('fixture/private', commit, '');
  assert.equal(preview.commit, commit);
  assert.equal(preview.directory, '');
  assert.equal(preview.source.serverSource, files['server.mjs']);
  assert.equal(JSON.stringify(preview).includes(token), false);
  assert.deepEqual(host.status(), { configured: true, login: 'fixture' });
});

test('GitHub account save preserves an existing staging collision', async (t) => {
  const { host, root } = fixture(t);
  await host.connect(token);
  const target = path.join(root, 'github-account.json');
  const before = readFileSync(target, 'utf8');
  const id = '00000000-0000-4000-8000-000000000001';
  const staging = path.join(root, '.github-' + id);
  writeFileSync(staging, 'other writer', { mode: 0o600 });
  const random = t.mock.method(crypto, 'randomUUID', () => id);
  syncBuiltinESMExports();
  try {
    await assert.rejects(host.connect(token), { code: 'EEXIST' });
    assert.equal(readFileSync(staging, 'utf8'), 'other writer');
    assert.equal(readFileSync(target, 'utf8'), before);
    assert.deepEqual(host.status(), { configured: true, login: 'fixture' });
  } finally {
    random.mock.restore();
    syncBuiltinESMExports();
  }
});

test('Agent repository selection rejects public, read-only and unverified repositories', async (t) => {
  const { host, refuse } = fixture(t);
  await host.connect(token);
  const selected = await host.agentRepositoryCredential('fixture/private');
  assert.equal(selected.repository, 'fixture/private');
  assert.equal(selected.login, 'fixture');
  assert.equal(selected.token, token);
  await assert.rejects(host.agentRepositoryCredential('fixture/public'), /not-verified-private/);
  await assert.rejects(host.agentRepositoryCredential('fixture/readonly'), /write-unverified/);
  await assert.rejects(host.agentRepositoryCredential('fixture/private', 'bad'));
  refuse();
  await assert.rejects(host.agentRepositoryCredential('fixture/private'));
  assert.deepEqual(host.status(), { configured: true, login: 'fixture' });
});
