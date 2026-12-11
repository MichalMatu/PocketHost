import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { GitHubAccountHost } from '../../src/modules/host/github-account.ts';
import { suggestPythonFrontendCommands } from '../../src/modules/host/python-frontend-command-plan.ts';
import { suggestPythonHttpSettings } from '../../src/modules/host/python-http-hints.ts';
import { suggestPythonGuestPackages } from '../../src/modules/host/python-guest-package-hints.ts';

const commit = 'a'.repeat(40);
const root = 'b'.repeat(40);
const tree = 'c'.repeat(40);
const token = 'github_pat_fixture_not_a_real_credential_123456';

function fixture(t, options = {}) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'python-github-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const files = {
    'server.py': Buffer.from(
      'host = os.getenv("APP_HOST", "127.0.0.1")\nport = int(os.getenv("APP_PORT", "8000"))',
    ),
    'backend/app/main.py': Buffer.from('@app.get("/health")\ndef health(): pass'),
    'backend/requirements.txt': Buffer.from(
      'fastapi==0.139.0\n' + (options.opencv ? 'opencv-python==5.0.0.93\n' : ''),
    ),
    'frontend/package.json': Buffer.from(
      JSON.stringify({
        scripts: { build: 'vite build' },
        devDependencies: { vite: '^6.0.0' },
      }),
    ),
    'frontend/package-lock.json': Buffer.from(
      JSON.stringify({
        lockfileVersion: 3,
        packages: { 'node_modules/vite': { bin: { vite: 'bin/vite.js' } } },
      }),
    ),
    'frontend/public/icon.png': Buffer.from([0, 1, 2, 255]),
  };
  const entries = Object.entries(files).map(([path, bytes]) => ({
    path,
    type: 'blob',
    mode: '100644',
    size: bytes.length,
    sha: createHash('sha1')
      .update('blob ' + bytes.length + '\0')
      .update(bytes)
      .digest('hex'),
  }));
  const calls = [];
  const host = new GitHubAccountHost(path.join(folder, 'private'), async (url, init) => {
    assert.equal(url.origin, 'https://api.github.com');
    assert.equal(init.redirect, 'error');
    assert.equal(init.method, 'GET');
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer ' + token);
    calls.push(url.pathname + url.search);
    if (url.pathname === '/user') return Response.json({ login: 'fixture' });
    if (url.pathname === '/user/repos')
      return Response.json([{ full_name: 'fixture/private', private: true }]);
    if (url.pathname.endsWith('/commits/' + commit))
      return Response.json({ sha: commit, commit: { tree: { sha: root } } });
    if (url.pathname.endsWith('/git/trees/' + root))
      return Response.json({
        truncated: false,
        tree: [{ path: 'apps', type: 'tree', mode: '040000', sha: tree }],
      });
    if (url.pathname.endsWith('/git/trees/' + tree)) {
      assert.equal(url.searchParams.get('recursive'), '1');
      return Response.json({
        truncated: options.truncated ?? false,
        tree: options.special
          ? [...entries, { path: 'link', type: 'blob', mode: '120000', size: 2, sha: root }]
          : entries,
      });
    }
    const entry = entries.find((item) => url.pathname.endsWith('/git/blobs/' + item.sha));
    assert.ok(entry);
    return Response.json({
      sha: entry.sha,
      size: entry.size,
      encoding: 'base64',
      content: options.corrupt
        ? Buffer.from('wrong').toString('base64')
        : files[entry.path].toString('base64'),
    });
  });
  return { host, calls, files };
}

test('authenticated Python preview reviews pinned nested source without reading all blobs', async (t) => {
  const { host, calls } = fixture(t);
  await host.connect(token);
  const preview = await host.previewPythonSource('fixture/private', commit, 'apps');
  assert.equal(preview.plan.entrypoint, 'server.py');
  assert.equal(preview.plan.requirementsFile, 'backend/requirements.txt');
  assert.deepEqual(preview.plan.frontend, { directory: 'frontend', npmLock: true });
  assert.equal(preview.frontendBuild, 'vite build');
  assert.deepEqual(preview.frontendCommands, { vite: 'vite' });
  assert.deepEqual(preview.httpSuggestions, {
    hostEnvironment: 'APP_HOST',
    portEnvironment: 'APP_PORT',
    readinessPath: '/health',
  });
  assert.deepEqual(preview.guestPackageSuggestions, []);
  assert.equal(calls.filter((call) => call.includes('/git/blobs/')).length, 5);
  assert.equal(JSON.stringify(preview).includes(token), false);
});

test('host-only Python import verifies exact blob bytes including binary assets', async (t) => {
  const { host, files } = fixture(t);
  await host.connect(token);
  const imported = await host.readPythonSource('fixture/private', commit, 'apps');
  assert.equal(imported.commit, commit);
  assert.deepEqual({ ...imported.files }, files);
});

test('incomplete trees, symlinks and corrupt blob content are refused', async (t) => {
  for (const options of [{ truncated: true }, { special: true }, { corrupt: true }]) {
    const { host } = fixture(t, options);
    await host.connect(token);
    await assert.rejects(host.readPythonSource('fixture/private', commit, 'apps'));
  }
});

test('suggests only unambiguous locked build binaries including nested npm scripts', () => {
  const scripts = {
    build: 'npm run typecheck && vite build',
    typecheck: 'tsc --noEmit && npm run typecheck:e2e',
    'typecheck:e2e': 'tsc --noEmit -p tsconfig.e2e.json',
  };
  const manifest = { scripts, devDependencies: { vite: '^6', typescript: '^5' } };
  const packages = {
    'node_modules/vite': { bin: { vite: 'bin/vite.js' } },
    'node_modules/typescript': { bin: { tsc: 'bin/tsc', tsserver: 'bin/tsserver' } },
    'node_modules/eslint': { bin: { eslint: 'bin/eslint.js' } },
  };
  const lock = { lockfileVersion: 3, packages };
  assert.deepEqual(suggestPythonFrontendCommands(manifest, lock), {
    tsc: 'typescript',
    vite: 'vite',
  });
  for (const build of [
    'vite build; echo x',
    'vite build || tsc',
    'npm run build',
    'npm run missing',
    'eslint .',
    'vite build &&',
    'vite "$(echo x)"',
  ]) {
    assert.equal(
      suggestPythonFrontendCommands({ ...manifest, scripts: { ...scripts, build } }, lock),
      null,
    );
  }
  assert.equal(
    suggestPythonFrontendCommands(manifest, {
      ...lock,
      packages: { ...packages, 'node_modules/other': { bin: { vite: 'index.js' } } },
    }),
    null,
  );
  assert.equal(suggestPythonFrontendCommands(manifest, {}), null);
});

test('HTTP hints require a unique pair and literal route, preferring explicit readiness', () => {
  const config =
    'HOST = os.environ.get("APP_HOST", "127.0.0.1")\nPORT = int(os.environ.get("APP_PORT", "8000"))';
  const route = '"/api/health/ready": lambda: health.handle_readiness(handler),';
  assert.deepEqual(suggestPythonHttpSettings([config, route, '@app.get("/health")']), {
    hostEnvironment: 'APP_HOST',
    portEnvironment: 'APP_PORT',
    readinessPath: '/api/health/ready',
  });
  for (const sources of [
    [config],
    [route],
    [config, route, 'other = os.getenv("OTHER_HOST", "")'],
    [config, '@app.get("/health")', '@app.get("/healthz")'],
    [config.replace('APP_PORT', 'OTHER_PORT'), route],
    ['"""' + config + '"""', route],
    [config, '# @app.get("/health")'],
  ]) {
    assert.equal(suggestPythonHttpSettings(sources), null);
  }
});

test('guest-package hints are limited to the qualified unconditional OpenCV pin', async (t) => {
  const expected = ['libxcb1', 'libgl1', 'libglib2.0-0'];
  const { host } = fixture(t, { opencv: true });
  await host.connect(token);
  const preview = await host.previewPythonSource('fixture/private', commit, 'apps');
  assert.deepEqual(preview.guestPackageSuggestions, expected);
  assert.deepEqual(suggestPythonGuestPackages('opencv-python==5.0.0.93 # tested'), expected);
  for (const requirements of [
    '# opencv-python==5.0.0.93',
    'opencv-python==4.12.0.88',
    'opencv-python-headless==5.0.0.93',
    'opencv-python==5.0.0.93; python_version < "3.12"',
    'opencv-python==5.0.0.93\nopencv-contrib-python==5.0.0.93',
    'opencv-python>=5.0.0.93',
  ]) {
    assert.deepEqual(suggestPythonGuestPackages(requirements), []);
  }
});
