import assert from 'node:assert/strict';
import test from 'node:test';
import {
  previewPublicGitHubNodeSource,
  previewPinnedGitHubNodeSource,
} from '../../src/modules/host/node-github-source.ts';

const sha = 'a'.repeat(40);
const treeSha = 'b'.repeat(40);
const manifest = {
  name: 'public-test-node',
  version: '1.0.0',
  scripts: { start: 'node server.mjs' },
};
const lockfile = {
  name: 'public-test-node',
  version: '1.0.0',
  lockfileVersion: 3,
  packages: { '': { name: 'public-test-node', version: '1.0.0' } },
};
const entry = "console.log('public preview only')";
function fixture(overrides = {}) {
  const seen = [];
  const get = async (url, init) => {
    seen.push({ url, init });
    const name = url.split('/contents/')[1]?.split('?')[0];
    const entries = {
      'package.json': manifest,
      'package-lock.json': lockfile,
      'server.mjs': entry,
    };
    let response =
      url === 'https://api.github.com/repos/example/safe-node'
        ? { private: false, full_name: 'example/safe-node', default_branch: 'main' }
        : url.endsWith('/commits/main')
          ? { sha, commit: { tree: { sha: treeSha } } }
          : url.includes('/git/trees/' + treeSha)
            ? { truncated: false, tree: [] }
            : name
              ? {
                  type: 'file',
                  name,
                  path: name,
                  encoding: 'base64',
                  content: Buffer.from(
                    typeof entries[name] === 'string'
                      ? entries[name]
                      : JSON.stringify(entries[name] ?? ''),
                  ).toString('base64'),
                }
              : {};
    if (typeof overrides.change === 'function') response = overrides.change(url, response);
    const status = overrides.status ?? 200;
    return new Response(JSON.stringify(response), { status });
  };
  return { seen, get };
}

test('GitHub preview pins 3 exact root files to one immutable public commit', async () => {
  const { seen, get } = fixture();
  const preview = await previewPublicGitHubNodeSource('example/safe-node', get);
  assert.equal(preview.repository, 'example/safe-node');
  assert.equal(preview.commit, sha);
  assert.deepEqual(preview.source.packageJson, manifest);
  assert.deepEqual(preview.source.packageLock, lockfile);
  assert.equal(preview.source.serverSource, entry);
  assert.equal(preview.plan.dependencyCount, 0);
  assert.equal(seen.length, 6);
  assert.equal(
    seen[5].url,
    'https://api.github.com/repos/example/safe-node/git/trees/' + treeSha + '?recursive=1',
  );
  assert.deepEqual(
    seen.slice(2, 5).map((request) => request.url),
    ['package.json', 'package-lock.json', 'server.mjs'].map(
      (name) => 'https://api.github.com/repos/example/safe-node/contents/' + name + '?ref=' + sha,
    ),
  );
  for (const { url, init } of seen) {
    assert.equal(new URL(url).origin, 'https://api.github.com');
    assert.equal(init.method, 'GET');
    assert.equal(init.redirect, 'error');
    assert.equal(init.headers.Authorization, undefined);
  }
});

test('GitHub non-build preview preserves pinned runtime modules', async () => {
  const moduleSource = 'export const ready = true;\n';
  const serverSource = "import './src/handler.js'\n";
  const { seen, get } = fixture({
    change: (url, data) => {
      if (url.includes('/git/trees/' + treeSha))
        return {
          truncated: false,
          tree: [
            {
              path: 'src/handler.js',
              type: 'blob',
              mode: '100644',
              size: Buffer.byteLength(moduleSource),
            },
          ],
        };
      if (url.includes('/contents/src/handler.js?'))
        return {
          type: 'file',
          name: 'handler.js',
          path: 'src/handler.js',
          encoding: 'base64',
          content: Buffer.from(moduleSource).toString('base64'),
        };
      if (url.includes('/contents/server.mjs?'))
        return {
          ...data,
          content: Buffer.from(serverSource).toString('base64'),
        };
      return data;
    },
  });
  const preview = await previewPublicGitHubNodeSource('example/safe-node', get);
  assert.equal(preview.plan.commands.build, null);
  assert.equal(preview.source.serverSource, serverSource);
  assert.deepEqual(preview.source.extraFiles, { 'src/handler.js': moduleSource });
  assert.ok(seen.some(({ url }) => url.endsWith('/contents/src/handler.js?ref=' + sha)));
});

test('GitHub non-build preview refuses unsafe runtime module symlinks', async () => {
  const { get } = fixture({
    change: (url, data) =>
      url.includes('/git/trees/' + treeSha)
        ? {
            truncated: false,
            tree: [{ path: 'src/handler.js', type: 'blob', mode: '120000', size: 20 }],
          }
        : data,
  });
  await assert.rejects(
    previewPublicGitHubNodeSource('example/safe-node', get),
    /Unsupported GitHub frontend source file/,
  );
});

test('GitHub build preview imports bounded frontend text files at one pinned SHA', async () => {
  const requests = [];
  const buildManifest = {
    ...manifest,
    scripts: { start: 'node server.mjs', build: 'vite build' },
  };
  const extras = {
    'index.html': '<main id="app"></main>',
    'src/main.ts': 'document.body.textContent = "hello"',
    'src/style.css': 'body { color: red }',
    'vite.config.ts': 'export default {}',
  };
  const get = async (url) => {
    requests.push(url);
    const part = url.split('/contents/')[1]?.split('?')[0];
    const obj = url.endsWith('/safe-node')
      ? { private: false, full_name: 'example/safe-node', default_branch: 'main' }
      : url.endsWith('/commits/main')
        ? { sha, commit: { tree: { sha: treeSha } } }
        : url.includes('/git/trees/' + treeSha)
          ? {
              truncated: false,
              tree: Object.entries(extras).map(([path, value]) => ({
                path,
                type: 'blob',
                mode: '100644',
                size: Buffer.byteLength(value),
              })),
            }
          : part
            ? {
                type: 'file',
                name: part.split('/').at(-1),
                path: part,
                encoding: 'base64',
                content: Buffer.from(
                  typeof {
                    'package.json': buildManifest,
                    'package-lock.json': lockfile,
                    'server.mjs': entry,
                    ...extras,
                  }[part] === 'string'
                    ? {
                        'package.json': buildManifest,
                        'package-lock.json': lockfile,
                        'server.mjs': entry,
                        ...extras,
                      }[part]
                    : JSON.stringify(
                        {
                          'package.json': buildManifest,
                          'package-lock.json': lockfile,
                          'server.mjs': entry,
                          ...extras,
                        }[part],
                      ),
                ).toString('base64'),
              }
            : {};
    return new Response(JSON.stringify(obj), { status: 200 });
  };
  const result = await previewPublicGitHubNodeSource('example/safe-node', get);
  assert.equal(result.commit, sha);
  assert.deepEqual(result.source.extraFiles, extras);
  assert.equal(requests.length, 10);
  assert.ok(
    requests
      .slice(3)
      .every(
        (url) =>
          url.endsWith('?ref=' + sha) || url.endsWith('/git/trees/' + treeSha + '?recursive=1'),
      ),
  );
});

test('GitHub build preview refuses symlinks, unsafe paths and mislabeled binary source', async () => {
  for (const path of ['public/logo.png', 'src/secrets/.env', 'src/config.ts']) {
    const get = async (url) => {
      const file = url.split('/contents/')[1]?.split('?')[0];
      const response = url.endsWith('/safe-node')
        ? { private: false, full_name: 'example/safe-node', default_branch: 'main' }
        : url.endsWith('/commits/main')
          ? { sha, commit: { tree: { sha: treeSha } } }
          : url.includes('/git/trees/')
            ? {
                truncated: false,
                tree: [
                  {
                    path,
                    type: 'blob',
                    mode: path === 'src/config.ts' ? '120000' : '100644',
                    size: 20,
                  },
                ],
              }
            : file
              ? {
                  type: 'file',
                  name: file.split('/').at(-1),
                  path: file,
                  encoding: 'base64',
                  content: Buffer.from(
                    file === 'package.json'
                      ? JSON.stringify({
                          ...manifest,
                          scripts: { start: 'node server.mjs', build: 'vite build' },
                        })
                      : file === 'package-lock.json'
                        ? JSON.stringify(lockfile)
                        : entry,
                  ).toString('base64'),
                }
              : {};
      return new Response(JSON.stringify(response), { status: 200 });
    };
    await assert.rejects(
      previewPublicGitHubNodeSource('example/safe-node', get),
      /Unsupported GitHub frontend source|Node binary asset format mismatch/,
    );
  }
});

test('GitHub pinned frontend tree loads media asset base64 without lossy UTF8 conversion', async () => {
  const calls = [];
  const get = async (url) => {
    calls.push(url);
    const name = url.split('/contents/')[1]?.split('?')[0];
    const content =
      name === 'package.json'
        ? JSON.stringify({
            ...manifest,
            scripts: { start: 'node server.mjs', build: 'vite build' },
          })
        : name === 'package-lock.json'
          ? JSON.stringify(lockfile)
          : name === 'server.mjs'
            ? entry
            : '';
    const result = url.endsWith('/safe-node')
      ? { private: false, full_name: 'example/safe-node', default_branch: 'main' }
      : url.endsWith('/commits/main')
        ? { sha, commit: { tree: { sha: treeSha } } }
        : url.includes('/git/trees/')
          ? {
              truncated: false,
              tree: [
                { path: 'index.html', type: 'blob', mode: '100644', size: 24 },
                { path: 'public/logo.png', type: 'blob', mode: '100644', size: 68 },
              ],
            }
          : name
            ? {
                type: 'file',
                name: name.split('/').at(-1),
                path: name,
                encoding: 'base64',
                content:
                  name === 'public/logo.png'
                    ? 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2WcAAAAASUVORK5CYII='
                    : Buffer.from(
                        name === 'index.html' ? '<img src="/logo.png">' : content,
                      ).toString('base64'),
              }
            : {};
    return new Response(JSON.stringify(result), { status: 200 });
  };
  const preview = await previewPublicGitHubNodeSource('example/safe-node', get);
  assert.equal(
    preview.source.assetFiles['public/logo.png'],
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2WcAAAAASUVORK5CYII=',
  );
  assert.equal(preview.source.extraFiles['index.html'], '<img src="/logo.png">');
  assert.ok(calls.every((url) => url.startsWith('https://api.github.com/repos/')));
  assert.ok(
    calls.filter((url) => url.includes('/contents/')).every((url) => url.endsWith('?ref=' + sha)),
  );
});
test('GitHub pinned frontend tree rejects fake png content', async () => {
  const get = async (url) => {
    const file = url.split('/contents/')[1]?.split('?')[0];
    const result = url.endsWith('/safe-node')
      ? { private: false, full_name: 'example/safe-node', default_branch: 'main' }
      : url.endsWith('/commits/main')
        ? { sha, commit: { tree: { sha: treeSha } } }
        : url.includes('/git/trees/')
          ? {
              truncated: false,
              tree: [{ path: 'public/logo.png', type: 'blob', mode: '100644', size: 20 }],
            }
          : file
            ? {
                type: 'file',
                name: file.split('/').at(-1),
                path: file,
                encoding: 'base64',
                content: Buffer.from(
                  file === 'package.json'
                    ? JSON.stringify({
                        ...manifest,
                        scripts: { start: 'node server.mjs', build: 'vite build' },
                      })
                    : file === 'package-lock.json'
                      ? JSON.stringify(lockfile)
                      : file === 'server.mjs'
                        ? entry
                        : 'not a valid png',
                ).toString('base64'),
              }
            : {};
    return new Response(JSON.stringify(result), { status: 200 });
  };
  await assert.rejects(previewPublicGitHubNodeSource('example/safe-node', get), /format mismatch/);
});

test('GitHub preview rejects URLs, nested paths and hostile repo names without requesting network', async () => {
  let accessed = 0;
  const get = async () => {
    accessed++;
    throw new Error('No network call was permitted');
  };
  for (const name of [
    'https://github.com/example/safe-node',
    'example/safe-node/another',
    '../safe-node',
    'example/..',
    'example/safe-node.git',
    'example/x?ref=abc',
    'example/x#fragment',
    'example//safe-node',
  ]) {
    await assert.rejects(previewPublicGitHubNodeSource(name, get), /GitHub repository/);
  }
  assert.equal(accessed, 0);
});

test('GitHub preview rejects private or redirected repository metadata', async () => {
  const secret = fixture({
    change: (url, data) => (url.endsWith('/safe-node') ? { ...data, private: true } : data),
  });
  await assert.rejects(previewPublicGitHubNodeSource('example/safe-node', secret.get), /public/);
  assert.equal(secret.seen.length, 1);
  const redirected = fixture({ status: 302 });
  await assert.rejects(
    previewPublicGitHubNodeSource('example/safe-node', redirected.get),
    /request failed/,
  );
  assert.equal(redirected.seen.length, 1);
});

test('GitHub preview rejects a symlink or mismatched source identity', async () => {
  for (const alteration of [
    { type: 'symlink' },
    { path: 'nested/server.mjs' },
    { encoding: 'utf-16' },
    { content: '$not-base64$' },
  ]) {
    const { get } = fixture({
      change: (url, data) =>
        url.includes('/contents/server.mjs?') ? { ...data, ...alteration } : data,
    });
    await assert.rejects(
      previewPublicGitHubNodeSource('example/safe-node', get),
      /root file|encoding/,
    );
  }
});

test('GitHub preview enforces declared response budgets before consuming data', async () => {
  let calls = 0;
  const get = async () => {
    calls++;
    return new Response('{"data":"too-large"}', {
      status: 200,
      headers: { 'Content-Length': '1000000' },
    });
  };
  await assert.rejects(previewPublicGitHubNodeSource('example/safe-node', get), /exceeds limit/);
  assert.equal(calls, 1);
});

test('GitHub preview rejects mismatched manifest and lock without staging anything', async () => {
  const { get } = fixture({
    change: (url, data) =>
      url.includes('/contents/package-lock.json?')
        ? {
            ...data,
            content: Buffer.from(JSON.stringify({ ...lockfile, version: '9.9.9' })).toString(
              'base64',
            ),
          }
        : data,
  });
  await assert.rejects(previewPublicGitHubNodeSource('example/safe-node', get), /identity differs/);
});

test('pinned GitHub preview selects only regular files in the chosen project directory', async () => {
  const projectSha = 'c'.repeat(40);
  const seen = [];
  const files = {
    'package.json': JSON.stringify(manifest),
    'package-lock.json': JSON.stringify(lockfile),
    'server.mjs': entry,
    'src/handler.js': 'export const value = 1;',
  };
  const get = async (url) => {
    seen.push(url);
    const name = url.split('/contents/ops/')[1]?.split('?')[0];
    const value = url.endsWith('/commits/' + sha)
      ? { sha, commit: { tree: { sha: treeSha } } }
      : url.endsWith('/git/trees/' + treeSha)
        ? {
            truncated: false,
            tree: [{ path: 'ops', type: 'tree', mode: '040000', sha: projectSha }],
          }
        : url.endsWith('/git/trees/' + projectSha)
          ? {
              truncated: false,
              tree: Object.keys(files)
                .filter((name) => !name.includes('/'))
                .map((path) => ({ path, type: 'blob', mode: '100644' })),
            }
          : url.endsWith('/git/trees/' + projectSha + '?recursive=1')
            ? {
                truncated: false,
                tree: [
                  {
                    path: 'src/handler.js',
                    type: 'blob',
                    mode: '100644',
                    size: Buffer.byteLength(files['src/handler.js']),
                  },
                ],
              }
            : name && Object.hasOwn(files, name)
              ? {
                  type: 'file',
                  name: name.split('/').at(-1),
                  path: 'ops/' + name,
                  encoding: 'base64',
                  content: Buffer.from(files[name]).toString('base64'),
                }
              : assert.fail('Unexpected request: ' + url);
    return Response.json(value);
  };
  const preview = await previewPinnedGitHubNodeSource('example/private', sha, 'ops', get);
  assert.equal(preview.directory, 'ops');
  assert.equal(preview.commit, sha);
  assert.deepEqual(preview.source.extraFiles, { 'src/handler.js': files['src/handler.js'] });
  assert.equal(seen.filter((url) => url.includes('/contents/')).length, 4);
  assert.ok(
    seen
      .filter((url) => url.includes('/contents/'))
      .every((url) => url.includes('/contents/ops/') && url.endsWith('?ref=' + sha)),
  );
  await assert.rejects(
    previewPinnedGitHubNodeSource('example/private', sha, 'ops', get, true),
    /existing package manager lock/,
  );
  delete files['package-lock.json'];
  seen.length = 0;
  await assert.rejects(
    previewPinnedGitHubNodeSource('example/private', sha, 'ops', get),
    /regular manifest, lockfile and entrypoint/,
  );
  const draft = await previewPinnedGitHubNodeSource('example/private', sha, 'ops', get, true);
  assert.equal(draft.draftWithoutLock, true);
  assert.equal(draft.plan, null);
  assert.equal(draft.source.packageLock, null);
  assert.deepEqual(draft.source.packageJson, manifest);
  assert.deepEqual(draft.source.extraFiles, { 'src/handler.js': files['src/handler.js'] });
  assert.ok(!seen.some((url) => url.includes('/contents/ops/package-lock.json')));
  files['pnpm-lock.yaml'] = 'lockfileVersion: 9';
  await assert.rejects(
    previewPinnedGitHubNodeSource('example/private', sha, 'ops', get, true),
    /existing package manager lock/,
  );
  delete files['pnpm-lock.yaml'];
  files['package.json'] = JSON.stringify({ ...manifest, packageManager: 'pnpm@9.0.0' });
  await assert.rejects(
    previewPinnedGitHubNodeSource('example/private', sha, 'ops', get, true),
    /ordinary npm/,
  );
});

test('pinned preview rejects hostile directory and unpinned reference before any fetch', async () => {
  const get = async () => assert.fail('Unexpected fetch');
  await assert.rejects(previewPinnedGitHubNodeSource('example/private', sha, '../ops', get));
  await assert.rejects(previewPinnedGitHubNodeSource('example/private', 'main', 'ops', get));
});
