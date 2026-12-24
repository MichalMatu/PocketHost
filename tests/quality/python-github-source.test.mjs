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

test('pinned Python disk artifact preserves bounded bytes and cleans refused imports', async () => {
  const [
    { createHash },
    { readFileSync, readdirSync, existsSync },
    { join },
    { withPinnedPythonArtifact },
    { withSourceArtifactScratch },
  ] = await Promise.all([
    import('node:crypto'),
    import('node:fs'),
    import('node:path'),
    import('../../src/modules/host/python-github-source.ts'),
    import('../../src/modules/host/hosting-source-artifact.ts'),
  ]);
  const oneMiB = 1024 * 1024;
  const selection = { repository: 'fixture/private', commit: 'a'.repeat(40), directory: 'apps' };
  const root = 'b'.repeat(40),
    subtree = 'c'.repeat(40);
  const hash = (bytes) =>
    createHash('sha1')
      .update('blob ' + bytes.length + '\0')
      .update(bytes)
      .digest('hex');
  const spec = [
    ['server.py', 10],
    ['assets/large.bin', 8 * oneMiB],
    ['assets/second.bin', 8 * oneMiB],
    ['templates/empty.txt', 0],
    ...Array.from({ length: 64 }, (_, i) => ['assets/part-' + i + '.txt', 1024]),
  ];
  const rows = spec.map(([path, size], index) => ({
    path,
    size,
    sha: hash(Buffer.alloc(size, index % 251)),
    type: 'blob',
    mode: '100644',
    index,
  }));
  const fixture = (entries = rows, corrupt = false, truncated = false) => {
    let reads = 0,
      active = 0,
      peak = 0;
    const read = async (route, limit) => {
      assert.ok(Number.isInteger(limit) && limit > 0);
      if (route === '/commits/' + selection.commit)
        return { sha: selection.commit, commit: { tree: { sha: root } } };
      if (route === '/git/trees/' + root)
        return {
          sha: root,
          truncated: false,
          tree: [{ path: 'apps', type: 'tree', mode: '040000', sha: subtree }],
        };
      if (route === '/git/trees/' + subtree + '?recursive=1')
        return {
          sha: subtree,
          truncated,
          tree: entries.map(({ path, size, sha, type, mode }) => ({ path, size, sha, type, mode })),
        };
      reads++;
      active++;
      peak = Math.max(active, peak);
      try {
        await Promise.resolve();
        const item = entries.find((row) => route === '/git/blobs/' + row.sha);
        assert.ok(item);
        // Keep equal-content object identity valid for duplicate Git blob IDs.
        const bytes = Buffer.alloc(item.size, item.index % 251);
        if (corrupt && item.size > 0) bytes[0] ^= 1;
        return {
          sha: item.sha,
          size: item.size,
          encoding: 'base64',
          content: bytes.toString('base64'),
        };
      } finally {
        active--;
      }
    };
    return { read, metrics: () => ({ reads, peak }) };
  };
  const expected = fixture();
  const scratch = [];
  const stage = (f, consume) =>
    withSourceArtifactScratch('python', (dir) => {
      scratch.push(dir);
      return withPinnedPythonArtifact({ ...selection, read: f.read }, dir, consume);
    });
  let consumed = 0;
  await stage(expected, ({ repository, commit, directory, artifact, entries }) => {
    consumed++;
    assert.deepEqual({ repository, commit, directory }, selection);
    assert.equal(entries.length, rows.length);
    assert.equal(
      artifact.bytes,
      rows.reduce((sum, row) => sum + row.size, 0),
    );
    const byName = new Map(rows.map((row) => [row.path, row]));
    for (const entry of entries) {
      const row = byName.get(entry.name);
      assert.ok(row);
      const stored = artifact.files.find((file) => file.relative === entry.relative);
      assert.ok(stored);
      const bytes = readFileSync(join(artifact.directory, entry.relative));
      assert.equal(bytes.length, row.size);
      assert.equal(hash(bytes), row.sha);
      assert.equal(createHash('sha256').update(bytes).digest('hex'), stored.sha256);
    }
    assert.equal(readdirSync(artifact.directory).length, entries.length);
  });
  assert.equal(consumed, 1);
  assert.deepEqual(expected.metrics(), { reads: rows.length, peak: 1 });
  const refused = fixture(rows, true);
  await assert.rejects(
    stage(refused, () => {
      consumed++;
    }),
    /blob content mismatch/,
  );
  const tooBig = fixture(
    Array.from({ length: 9 }, (_, i) => ({
      path: 'file-' + i + '.bin',
      size: 8 * oneMiB,
      sha: 'a'.repeat(40),
      type: 'blob',
      mode: '100644',
      index: i,
    })),
  );
  await assert.rejects(
    stage(tooBig, () => {
      consumed++;
    }),
    /exceeds budget/,
  );
  assert.equal(tooBig.metrics().reads, 0);
  const tooMany = fixture(
    Array.from({ length: 2049 }, (_, i) => ({
      path: 'file-' + i + '.txt',
      size: 0,
      sha: 'a'.repeat(40),
      type: 'blob',
      mode: '100644',
      index: i,
    })),
  );
  await assert.rejects(
    stage(tooMany, () => {
      consumed++;
    }),
    /exceeds budget/,
  );
  assert.equal(tooMany.metrics().reads, 0);
  const incomplete = fixture(rows, false, true);
  await assert.rejects(
    stage(incomplete, () => {
      consumed++;
    }),
    /Incomplete/,
  );
  assert.equal(incomplete.metrics().reads, 0);
  assert.equal(consumed, 1);
  assert.ok(scratch.every((dir) => !existsSync(dir)));
});
