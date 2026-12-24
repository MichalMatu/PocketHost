import assert from 'node:assert/strict';
import test from 'node:test';
import { stageNodeGithubArtifact } from '../../src/modules/host/node-github-artifact-http.ts';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NodeProjectHost } from '../../src/modules/host/node-project-host.ts';
import {
  reviewPinnedGitHubNodeArtifact,
  stagePinnedGitHubNodeArtifact,
} from '../../src/modules/host/node-github-artifact.ts';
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

test('GitHub preview retains pinned large entry and frontend bytes within the shared budget', async () => {
  const source = '//' + 'e'.repeat(121032);
  const client = '//' + 'c'.repeat(129162);
  const previewFor = (text) =>
    fixture({
      change: (url, data) => {
        if (url.includes('/git/trees/' + treeSha))
          return {
            truncated: false,
            tree: [
              {
                path: 'public/client.js',
                type: 'blob',
                mode: '100644',
                size: Buffer.byteLength(text),
              },
            ],
          };
        if (url.includes('/contents/public/client.js?'))
          return {
            type: 'file',
            name: 'client.js',
            path: 'public/client.js',
            encoding: 'base64',
            content: Buffer.from(text).toString('base64'),
          };
        if (url.includes('/contents/server.mjs?'))
          return { ...data, content: Buffer.from(source).toString('base64') };
        return data;
      },
    });
  const result = await previewPublicGitHubNodeSource('example/safe-node', previewFor(client).get);
  assert.equal(result.source.serverSource, source);
  assert.deepEqual(result.source.extraFiles, { 'public/client.js': client });
  await assert.rejects(
    previewPublicGitHubNodeSource('example/safe-node', previewFor('é'.repeat(65537)).get),
    /Unsupported GitHub frontend/,
  );
});

test('pinned GitHub large inventory streams verified blobs, skips irrelevant subtree and refuses incomplete or changed input without replacing prior candidate', async (t) => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'pockethost-node-git-artifact-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const staging = path.join(home, 'staging');
  mkdirSync(staging, { mode: 0o700 });
  const projects = new NodeProjectHost(path.join(home, 'projects'));
  const { id } = projects.create('Pinned large GitHub fixture');
  const first = projects.stage(
    id,
    { packageJson: manifest, packageLock: lockfile, serverSource: entry },
    null,
    0,
  ).project;
  const blobs = new Map();
  function file(name, data) {
    const bytes = Buffer.from(data);
    const gitSha = createHash('sha1')
      .update('blob ' + bytes.length + '\0')
      .update(bytes)
      .digest('hex');
    blobs.set(gitSha, bytes);
    return { path: name, type: 'blob', mode: '100644', size: bytes.length, sha: gitSha };
  }
  const sourceTree = 'c'.repeat(40),
    docsTree = 'd'.repeat(40);
  const root = [
    file('package.json', JSON.stringify(manifest)),
    file('package-lock.json', JSON.stringify(lockfile)),
    file('server.mjs', entry),
    { path: 'src', type: 'tree', mode: '040000', sha: sourceTree },
    { path: 'docs', type: 'tree', mode: '040000', sha: docsTree },
  ];
  const files = Array.from({ length: 60 }, (_, i) =>
    file('module-' + i + '.js', '/*' + String(i).padStart(2, '0') + 'a'.repeat(24 * 1024) + '*/'),
  );
  let incomplete = false,
    corrupt = false;
  const seen = [];
  const get = async (url, init) => {
    seen.push(url);
    assert.equal(init.redirect, 'error');
    let body;
    if (url.endsWith('/commits/' + sha)) body = { sha, commit: { tree: { sha: treeSha } } };
    else if (url.endsWith('/git/trees/' + treeSha)) body = { truncated: false, tree: root };
    else if (url.endsWith('/git/trees/' + sourceTree))
      body = { truncated: incomplete, tree: files };
    else if (url.includes('/git/blobs/')) {
      const oid = url.split('/').at(-1),
        bytes = blobs.get(oid);
      assert(bytes);
      const payload = corrupt ? Buffer.alloc(bytes.length, 0x78) : bytes;
      body = {
        sha: oid,
        size: bytes.length,
        encoding: 'base64',
        content: payload.toString('base64'),
      };
    } else assert.fail('Out-of-scope tree or unpinned request');
    return new Response(JSON.stringify(body));
  };
  const reviewed = await reviewPinnedGitHubNodeArtifact('example/safe-node', sha, '', get);
  assert.equal(reviewed.files.length, 63);
  assert(reviewed.bytes > 1100 * 1024);
  assert.equal(
    seen.some((url) => url.includes(docsTree) || url.includes('?recursive=1')),
    false,
  );
  // Review reads only the pinned manifest to identify the direct root entrypoint.
  assert.deepEqual(
    seen.filter((url) => url.includes('/git/blobs/')),
    ['https://api.github.com/repos/example/safe-node/git/blobs/' + root[0].sha],
  );
  const { createMutationQueue, createSourceAcquisitionQueue } =
    await import('../../src/modules/host/mutation-queue.ts');
  const serial = createMutationQueue();
  const acquire = createSourceAcquisitionQueue(serial);
  let acquisitions = 0;
  let gate;
  const stage = (selection) =>
    acquire(
      id,
      () => {
        const project = projects.inspect(id);
        if (
          project.candidateRelease !== first.candidateRelease ||
          project.deploymentCount !== first.deploymentCount
        )
          throw Error('Node candidate changed');
        return JSON.stringify(project);
      },
      (commit) => {
        acquisitions++;
        return stagePinnedGitHubNodeArtifact(
          projects,
          staging,
          id,
          first.candidateRelease,
          first.deploymentCount,
          selection,
          async (...args) => {
            if (gate) {
              const block = gate;
              gate = undefined;
              block.entered();
              await block.wait;
            }
            return get(...args);
          },
          commit,
        );
      },
    );
  incomplete = true;
  await assert.rejects(stage(reviewed), /inventory incomplete/);
  incomplete = false;
  await assert.rejects(stage({ ...reviewed, inventoryDigest: 'wrong' }), /inventory changed/);
  corrupt = true;
  await assert.rejects(stage(reviewed), /blob bytes mismatch/);
  corrupt = false;
  assert.equal(projects.inspect(id).candidateRelease, first.candidateRelease);
  assert.deepEqual(readdirSync(staging), []);
  let a5Entered, a5Release;
  const a5Started = new Promise((resolve) => (a5Entered = resolve));
  const a5Wait = new Promise((resolve) => (a5Release = resolve));
  gate = { entered: a5Entered, wait: a5Wait };
  const a5Before = acquisitions;
  const a5Pending = stage(reviewed);
  await a5Started;
  const a5Overlap = assert.rejects(stage(reviewed), /acquisition already pending/);
  let a5Timer;
  try {
    const a5Short = await Promise.race([
      serial(() => projects.create('A5 independent fixture')),
      new Promise(
        (_, reject) =>
          (a5Timer = setTimeout(() => reject(Error('independent mutation blocked')), 2500)),
      ),
    ]);
    assert.notEqual(a5Short.id, id);
  } finally {
    clearTimeout(a5Timer);
    a5Release();
  }
  const result = await a5Pending;
  await a5Overlap;
  assert.equal(acquisitions, a5Before + 1);
  assert.notEqual(result.project.candidateRelease, first.candidateRelease);
  const stored = projects.release(id, result.project.candidateRelease);
  assert.equal(stored.sourceFiles.length, 63);
  const readback = projects.candidateArtifact(id);
  assert.equal(readback.kind, 'artifact');
  assert.deepEqual(projects.candidateSourceReadback(id), readback);
  assert.equal(readback.release, result.project.candidateRelease);
  assert.equal(readback.revision, result.project.deploymentCount);
  assert.deepEqual(
    readback.files.map(({ relative, bytes, gitSha }) => ({ relative, bytes, gitSha })),
    reviewed.files,
  );
  assert(readback.files.every((item) => /^[a-f0-9]{64}$/.test(item.sha256)));
  for (const item of reviewed.files) {
    assert.deepEqual(readFileSync(path.join(stored.folder, item.relative)), blobs.get(item.gitSha));
  }
  assert.deepEqual(readdirSync(staging), []);
  assert.equal(projects.restoreCandidate(id).candidateRelease, first.candidateRelease);
  assert.equal(projects.candidateArtifact(id), null);
  assert.deepEqual(projects.candidateSourceReadback(id), projects.candidateSource(id));
  const afterRestore = projects.inspect(id);
  const reopened = projects.restoreCandidate(
    id,
    afterRestore.candidateRelease,
    afterRestore.deploymentCount,
    result.project.candidateRelease,
  );
  assert.equal(reopened.candidateRelease, result.project.candidateRelease);
  assert.deepEqual(projects.candidateSourceReadback(id).files, readback.files);
  const updated = projects.stage(
    id,
    {
      packageJson: manifest,
      packageLock: lockfile,
      serverSource: 'console.log("distinct small fixture")',
    },
    reopened.candidateRelease,
    reopened.deploymentCount,
  ).project;
  assert.notEqual(updated.candidateRelease, reopened.candidateRelease);
  assert.equal(updated.previousCandidate, reopened.candidateRelease);
  assert.equal(updated.activeRelease, reopened.activeRelease);
  assert.equal(projects.release(id, reopened.candidateRelease).sourceFiles.length, 63);
  assert.equal(projects.candidateArtifact(id), null);
});

test('artifact HTTP admission rejects unknown keys and stale revisions before owned scratch, and cleans on success/failure', async () => {
  const selection = {
    repository: 'example/safe-node',
    commit: sha,
    directory: '',
    inventoryDigest: 'a'.repeat(64),
    expectedCandidate: null,
    expectedRevision: 0,
  };
  let used = null;
  const call = async (root, parsed) => {
    used = root;
    assert.deepEqual(parsed, selection);
    assert.deepEqual(readdirSync(root), []);
    return 'staged';
  };
  await assert.rejects(
    stageNodeGithubArtifact({ ...selection, stagingRoot: '/foreign' }, call),
    /source revision/,
  );
  await assert.rejects(
    stageNodeGithubArtifact({ ...selection, expectedRevision: -1 }, call),
    /source revision/,
  );
  assert.equal(used, null);
  assert.equal(await stageNodeGithubArtifact(selection, call), 'staged');
  assert.equal(existsSync(used), false);
  await assert.rejects(
    stageNodeGithubArtifact(selection, async (root) => {
      used = root;
      throw new Error('interrupted');
    }),
    /interrupted/,
  );
  assert.equal(existsSync(used), false);
});

test('pinned GitHub artifact binds the manifest to one direct alternate root and excludes unrelated files', async (t) => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'pockethost-node-direct-artifact-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const staging = path.join(home, 'staging');
  mkdirSync(staging, { mode: 0o700 });
  const projects = new NodeProjectHost(path.join(home, 'projects'));
  const { id } = projects.create('Direct root fixture');
  const blobs = new Map();
  function file(name, input) {
    const bytes = Buffer.from(input);
    const gitSha = createHash('sha1')
      .update('blob ' + bytes.length + '\0')
      .update(bytes)
      .digest('hex');
    blobs.set(gitSha, bytes);
    return { path: name, type: 'blob', mode: '100644', size: bytes.length, sha: gitSha };
  }
  let command = 'node server.js';
  const lock = file('package-lock.json', JSON.stringify(lockfile));
  const main = file('server.js', entry);
  const unused = file('unrelated.js', 'console.log("not selected")');
  const seen = [];
  const get = async (url) => {
    seen.push(url);
    let body;
    if (url.endsWith('/commits/' + sha)) body = { sha, commit: { tree: { sha: treeSha } } };
    else if (url.endsWith('/git/trees/' + treeSha))
      body = {
        truncated: false,
        tree: [
          file('package.json', JSON.stringify({ ...manifest, scripts: { start: command } })),
          lock,
          main,
          unused,
        ],
      };
    else if (url.includes('/git/blobs/')) {
      const oid = url.split('/').at(-1),
        bytes = blobs.get(oid);
      assert(bytes);
      body = {
        sha: oid,
        size: bytes.length,
        encoding: 'base64',
        content: bytes.toString('base64'),
      };
    } else assert.fail('Unexpected unpinned request');
    return new Response(JSON.stringify(body));
  };
  const reviewed = await reviewPinnedGitHubNodeArtifact('example/safe-node', sha, '', get);
  assert.deepEqual(
    reviewed.files.map((file) => file.relative),
    ['package-lock.json', 'package.json', 'server.js'],
  );
  assert.equal(seen.filter((url) => url.includes('/git/blobs/')).length, 1);
  assert.equal(
    seen.some((url) => url.endsWith(unused.sha)),
    false,
  );
  const staged = await stagePinnedGitHubNodeArtifact(projects, staging, id, null, 0, reviewed, get);
  assert.equal(projects.release(id, staged.project.candidateRelease).entrypoint, 'server.js');
  assert.deepEqual(
    projects.candidateArtifact(id).files.map((file) => file.relative),
    ['package-lock.json', 'package.json', 'server.js'],
  );
  assert.deepEqual(readdirSync(staging), []);
  for (const invalid of ['node missing.js', 'node ../server.js', 'node server.js --flag']) {
    command = invalid;
    await assert.rejects(
      reviewPinnedGitHubNodeArtifact('example/safe-node', sha, '', get),
      /root file|direct root/,
    );
  }
  assert.equal(projects.inspect(id).candidateRelease, staged.project.candidateRelease);
});
