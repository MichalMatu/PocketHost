import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer, request } from 'node:http';
import { createServer as createSocket } from 'node:net';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const origin = 'http://127.0.0.1:8787';

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return server.address().port;
}

async function close(server) {
  server.closeAllConnections?.();
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

test('one actual HTTP owner session creates and stages isolated Static, Node and Python projects', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'pockethost-auth-hosting-'));
  const flags = {
    HOME: root,
    POCKETHOST_ENABLE_OWNED_SITE_DEV: '1',
    POCKETHOST_ENABLE_USER_SITES_DEV: '1',
    POCKETHOST_ENABLE_NODE_HOSTING_DEV: '1',
    POCKETHOST_NODE_ACCESS_MODE: 'protected',
    POCKETHOST_NODE_OWNER_TOKEN: '',
    POCKETHOST_LAN_AUTOSTART: '0',
    POCKETHOST_ENABLE_NODE_RUNTIME_DEV: '0',
    POCKETHOST_ENABLE_NODE_PUBLIC_DEV: '0',
    POCKETHOST_ENABLE_NODE_DEPENDENCIES_DEV: '0',
    POCKETHOST_ENABLE_NODE_BUILD_DEV: '0',
    POCKETHOST_ENABLE_NODE_BACKUPS_DEV: '0',
  };
  const previous = Object.fromEntries(Object.keys(flags).map((key) => [key, process.env[key]]));
  let server;
  let fleet;
  let site;
  let safeCleanup = true;
  try {
    Object.assign(process.env, flags);
    mkdirSync(join(root, 'Projects'), { mode: 0o700 });
    mkdirSync(join(root, '.local/state/pockethost'), { recursive: true, mode: 0o700 });
    for (const dir of ['services', 'logs']) mkdirSync(join(root, dir), { mode: 0o700 });
    // Import host adapters only after the isolated HOME is installed.
    const { PanelAuth } = await import('../../src/modules/host/panel-auth.ts');
    const { createPanelAuthBoundary } = await import('../../src/modules/host/panel-auth-http.ts');
    const { SiteFleetHost } = await import('../../src/modules/host/site-fleet-host.ts');
    const { ownedSiteFleetApi } = await import('../../apps/admin/plugins/site-fleet-api.ts');
    const { nodeProjectApi } = await import('../../apps/admin/plugins/node-project-api.ts');
    const { QuickTunnelRegistry } = await import('../../src/modules/host/quick-tunnel-session.mjs');
    const { PythonProjectHost } = await import('../../src/modules/host/python-project-host.ts');
    const { PythonProjectRuntime } =
      await import('../../src/modules/host/python-project-runtime.ts');
    const { PythonProjectWorkflow } =
      await import('../../src/modules/host/python-project-workflow.ts');
    const { createPythonProjectHttpApi } =
      await import('../../src/modules/host/python-project-http.ts');
    const { hostingOwnerAccess } = await import('../../src/modules/host/hosting-security.ts');
    const free = createSocket();
    const sitePort = await listen(free);
    await close(free);
    fleet = new SiteFleetHost(join(root, 'Projects', 'fixture-sites'), sitePort);
    const projectRoot = join(root, 'python-projects');
    const projects = new PythonProjectHost(projectRoot);
    const runtime = new PythonProjectRuntime({
      projectRoot,
      snapshotRoot: join(root, 'snapshots'),
      serviceRoot: join(root, 'services'),
      logRoot: join(root, 'logs'),
      registerFile: join(root, 'registry.json'),
      container: 'pockethost-python-qa',
    });
    const pythonSource = {
      async previewPythonSource(repository, commit, directory) {
        return { repository, commit, directory, plan: null };
      },
      async readPythonSource(repository, commit, directory) {
        return { repository, commit, directory, files: { 'server.py': Buffer.from('print(1)') } };
      },
    };
    const workflow = new PythonProjectWorkflow(
      projects,
      runtime,
      'pockethost-python-qa',
      pythonSource,
    );
    const noNamed = async (_kind, enabled) => ({ publications: [], enabled, tunnel: null });
    const { withSourceArtifactScratch } =
      await import('../../src/modules/host/hosting-source-artifact.ts');
    const { withPinnedStaticArtifact, reviewPinnedStaticSource } =
      await import('../../src/modules/host/static-github-source.ts');
    const prepareStatic = (version) => {
      const selection = {
        repository: 'fixture/site',
        commit: version.repeat(40),
        directory: 'docs',
      };
      const tree = 'b'.repeat(40);
      const subtree = 'c'.repeat(40);
      const files = [
        ['index.html', Buffer.from('artifact-' + version)],
        ['assets/Zażółć (1).txt', Buffer.from('data-' + version)],
        ['assets/empty.txt', Buffer.alloc(0)],
      ].map(([name, bytes]) => ({
        name,
        bytes,
        sha: createHash('sha1')
          .update('blob ' + bytes.length + '\0')
          .update(bytes)
          .digest('hex'),
      }));
      const read = async (route, limit) => {
        assert.ok(Number.isInteger(limit) && limit > 0);
        if (route === '/commits/' + selection.commit)
          return { sha: selection.commit, commit: { tree: { sha: tree } } };
        if (route === '/git/trees/' + tree)
          return {
            sha: tree,
            truncated: false,
            tree: [{ path: 'docs', type: 'tree', mode: '040000', sha: subtree }],
          };
        if (route === '/git/trees/' + subtree + '?recursive=1')
          return {
            sha: subtree,
            truncated: false,
            tree: files.map(({ name, bytes, sha }) => ({
              path: name,
              sha,
              type: 'blob',
              mode: '100644',
              size: bytes.length,
            })),
          };
        const asset = files.find((item) => route === '/git/blobs/' + item.sha);
        assert.ok(asset);
        return {
          sha: asset.sha,
          size: asset.bytes.length,
          encoding: 'base64',
          content: asset.bytes.toString('base64'),
        };
      };
      return { selection, files, read };
    };
    const fixtures = [prepareStatic('a'), prepareStatic('d')];
    const reviews = await Promise.all(
      fixtures.map(async ({ selection, read }) => reviewPinnedStaticSource(selection, read)),
    );
    const scratchRoots = [];
    let artifactReads = 0;
    let disconnect;
    const acquireArtifact = async (repository, commit, directory, digest, consume) => {
      artifactReads++;
      const fixture = fixtures.find(({ selection }) => selection.commit === commit);
      assert.ok(fixture);
      assert.deepEqual({ repository, commit, directory }, fixture.selection);
      const gate = disconnect;
      if (gate) {
        gate.enter();
        await gate.resume;
      }
      try {
        return await withSourceArtifactScratch('static', (scratch) => {
          scratchRoots.push(scratch);
          return withPinnedStaticArtifact(
            fixture.selection,
            digest,
            fixture.read,
            scratch,
            consume,
          );
        });
      } finally {
        gate?.finish();
      }
    };
    const handlers = new Map();
    const adapterServer = {
      middlewares: { use: (prefix, handler) => handlers.set(prefix, handler) },
    };
    ownedSiteFleetApi(
      () => fleet,
      () => {},
      () => new QuickTunnelRegistry(),
      noNamed,
      undefined,
      undefined,
      acquireArtifact,
    ).configureServer(adapterServer);
    nodeProjectApi({
      serviceRoot: join(root, 'services'),
      logRoot: join(root, 'logs'),
      publications: new QuickTunnelRegistry(),
    }).configureServer(adapterServer);
    handlers.set(
      '/api/v1/python-projects',
      createPythonProjectHttpApi(workflow, hostingOwnerAccess('protected', ''), noNamed),
    );
    const accountPath = join(root, 'account');
    const auth = new PanelAuth(accountPath);
    let boundary = createPanelAuthBoundary(auth);
    server = createServer((req, res) => {
      void boundary.middleware(req, res, () => {
        for (const [prefix, handler] of handlers) {
          if (req.url === prefix || req.url.startsWith(prefix + '/')) {
            req.url = req.url.slice(prefix.length) || '/';
            void Promise.resolve(handler(req, res)).catch(() => res.writeHead(500).end());
            return;
          }
        }
        res.writeHead(404).end();
      });
    });
    const port = await listen(server);
    let cookie = '';
    function call(route, { method = 'GET', intent, data, authenticated = true } = {}) {
      return new Promise((resolve, reject) => {
        const payload = data === undefined ? undefined : JSON.stringify(data);
        const req = request(
          {
            hostname: '127.0.0.1',
            port,
            path: route,
            method,
            headers: {
              host: '127.0.0.1:8787',
              connection: 'close',
              'x-pockethost-lan-proxy': '1',
              ...(authenticated && cookie ? { cookie } : {}),
              ...(intent ? { origin, 'x-pockethost-intent': intent } : {}),
              ...(payload === undefined
                ? {}
                : {
                    'content-type': 'application/json',
                    'content-length': Buffer.byteLength(payload),
                  }),
            },
          },
          (res) => {
            const chunks = [];
            res.on('data', (chunk) => chunks.push(chunk));
            res.on('error', reject);
            res.on('end', () => {
              const raw = Buffer.concat(chunks).toString('utf8');
              resolve({
                status: res.statusCode,
                data: raw ? JSON.parse(raw) : null,
                headers: res.headers,
              });
            });
          },
        );
        req.on('error', reject);
        req.setTimeout(15000, () => req.destroy(new Error('Fixture HTTP timeout')));
        req.end(payload);
      });
    }
    const password = randomBytes(24).toString('hex');
    await auth.initializeLocal('fixture-owner', password);
    const login = async () => {
      const result = await call('/api/v1/panel-auth/login', {
        method: 'POST',
        intent: 'panel-auth',
        data: { username: 'fixture-owner', password },
        authenticated: false,
      });
      assert.equal(result.status, 200);
      cookie = result.headers['set-cookie'][0].split(';')[0];
      assert.ok(cookie.length > 32);
    };
    const staticPath = '/api/v1/sites';
    const nodePath = '/api/v1/node-projects';
    const pythonPath = '/api/v1/python-projects';
    const create = (route, intent, name, authenticated = true) =>
      call(route, { method: 'POST', intent, data: { name }, authenticated });
    for (const [route, intent] of [
      [staticPath, 'owned-sites'],
      [nodePath, 'owned-node-project'],
      [pythonPath, 'owned-python-project'],
    ]) {
      assert.equal((await create(route, intent, 'Denied', false)).status, 401);
    }
    await login();
    for (const route of [nodePath, pythonPath]) {
      const result = await call(route + '/owner-session');
      assert.equal(result.status, 200);
      assert.equal(result.data.authorized, true);
      assert.equal(result.data.configured, false);
    }
    const staticCreate = await create(staticPath, 'owned-sites', 'Static auth fixture');
    assert.equal(staticCreate.status, 201);
    site = staticCreate.data.site.id;
    const siteRoute = staticPath + '/' + site;
    const deployed = await call(siteRoute + '/deploy', {
      method: 'PUT',
      intent: 'owned-sites',
      data: {
        files: [{ name: 'index.html', base64: Buffer.from('fixture-ready').toString('base64') }],
      },
    });
    assert.equal(deployed.status, 200);
    const start = () => call(siteRoute + '/start', { method: 'POST', intent: 'owned-sites' });
    const stop = () => call(siteRoute + '/stop', { method: 'POST', intent: 'owned-sites' });
    assert.equal((await start()).status, 200);
    assert.equal(
      await (await fetch('http://127.0.0.1:' + deployed.data.site.port)).text(),
      'fixture-ready',
    );
    assert.equal((await stop()).status, 200);
    assert.equal((await start()).status, 200);
    assert.equal(
      await (await fetch('http://127.0.0.1:' + deployed.data.site.port)).text(),
      'fixture-ready',
    );
    assert.equal((await stop()).status, 200);
    const nodeCreate = await create(nodePath, 'owned-node-project', 'Node auth fixture');
    assert.equal(nodeCreate.status, 201);
    const node = nodeCreate.data.project.id;
    const nodeStage = await call(nodePath + '/' + node + '/stage', {
      method: 'POST',
      intent: 'owned-node-project',
      data: {
        expectedCandidate: null,
        expectedRevision: 0,
        packageJson: {
          name: 'auth-fixture',
          version: '1.0.0',
          scripts: { start: 'node server.mjs' },
        },
        packageLock: {
          name: 'auth-fixture',
          version: '1.0.0',
          lockfileVersion: 3,
          packages: { '': { name: 'auth-fixture', version: '1.0.0' } },
        },
        serverSource:
          "import http from 'node:http';http.createServer((_,r)=>r.end('ok')).listen(0,'127.0.0.1');",
      },
    });
    assert.equal(nodeStage.status, 200);
    assert.match(nodeStage.data.project.candidateRelease, /^r-[a-f0-9]{32}$/);
    const pythonCreate = await create(pythonPath, 'owned-python-project', 'Python auth fixture');
    assert.equal(pythonCreate.status, 201);
    const python = pythonCreate.data.project.id;
    const pythonStage = await call(pythonPath + '/' + python + '/stage', {
      method: 'POST',
      intent: 'owned-python-project',
      data: {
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
        environment: {},
      },
    });
    assert.equal(pythonStage.status, 200);
    assert.match(pythonStage.data.project.candidateRelease, /^r-[a-f0-9]{32}$/);
    // Simulate the auth runtime restarting: the account persists, session does not.
    boundary = createPanelAuthBoundary(new PanelAuth(accountPath));
    for (const route of [staticPath, nodePath, pythonPath]) {
      assert.equal((await call(route)).status, 401);
    }
    for (const route of ['/archived', '/' + site + '/project-deletion-review']) {
      assert.equal((await call(staticPath + route)).status, 401);
    }
    await login();
    const staticReview = await call(siteRoute + '/project-deletion-review');
    assert.equal(staticReview.status, 200);
    assert.equal(staticReview.data.name, 'Static auth fixture');
    assert.equal(
      (
        await call(siteRoute + '/delete-project', {
          method: 'DELETE',
          intent: 'owned-sites',
          data: {
            approved: true,
            name: 'wrong',
            expectedRevision: staticReview.data.revision,
          },
        })
      ).status,
      409,
    );
    for (const [route, key] of [
      [staticPath, 'sites'],
      [nodePath, 'projects'],
      [pythonPath, 'projects'],
    ]) {
      const result = await call(route);
      assert.equal(result.status, 200);
      assert.equal(result.data[key].length, 1);
    }
    const second = await create(staticPath, 'owned-sites', 'Disposable deletion fixture');
    assert.equal(second.status, 201);
    const secondRoute = staticPath + '/' + second.data.site.id;
    const review = await call(secondRoute + '/project-deletion-review');
    assert.equal(review.status, 200);
    const approval = {
      approved: true,
      name: review.data.name,
      expectedRevision: review.data.revision,
    };
    assert.deepEqual(
      (
        await call(secondRoute + '/delete-project', {
          method: 'DELETE',
          intent: 'owned-sites',
          data: approval,
        })
      ).data,
      { deleted: second.data.site.id, revision: approval.expectedRevision },
    );
    assert.equal((await call(staticPath)).data.sites.length, 1);
    const imported = (fixture, review) => ({
      ...fixture.selection,
      digest: review.digest,
      name: 'Static GitHub artifact fixture',
      start: false,
    });
    const post = (route, data, authenticated = true, intent = 'owned-sites') =>
      call(route, { method: 'POST', intent, data, authenticated });
    const initialRequest = imported(fixtures[0], reviews[0]);
    assert.equal((await post(staticPath + '/import-github', initialRequest, false)).status, 401);
    assert.equal(
      (await post(staticPath + '/import-github', initialRequest, true, 'wrong')).status,
      403,
    );
    assert.equal(artifactReads, 0);
    assert.equal(
      (await post(staticPath + '/import-github', { ...initialRequest, digest: '0'.repeat(64) }))
        .status,
      400,
    );
    assert.equal(fleet.list().length, 1);
    const initialArtifact = await post(staticPath + '/import-github', initialRequest);
    assert.equal(initialArtifact.status, 201);
    const gitSite = initialArtifact.data.site;
    assert.equal(gitSite.state, 'stopped');
    assert.match(gitSite.activeRelease, /^r-[a-f0-9]{32}$/);
    const gitRoute = staticPath + '/' + gitSite.id;
    const releases = join(root, 'Projects', 'fixture-sites', gitSite.id, 'releases');
    const checkFiles = (release, fixture) => {
      for (const { name, bytes } of fixture.files)
        assert.deepEqual(readFileSync(join(releases, release, name)), bytes);
    };
    checkFiles(gitSite.activeRelease, fixtures[0]);
    const update = {
      ...fixtures[1].selection,
      digest: reviews[1].digest,
      expectedRelease: gitSite.activeRelease,
      expectedState: 'stopped',
    };
    const beforeUpdate = readdirSync(releases).sort();
    assert.equal(
      (await post(gitRoute + '/deploy-github', { ...update, expectedRelease: null })).status,
      409,
    );
    assert.equal(artifactReads, 2);
    assert.equal(
      (await post(gitRoute + '/deploy-github', { ...update, digest: '0'.repeat(64) })).status,
      400,
    );
    assert.deepEqual(readdirSync(releases).sort(), beforeUpdate);
    assert.equal(fleet.inspect(gitSite.id).activeRelease, gitSite.activeRelease);
    const updated = await post(gitRoute + '/deploy-github', update);
    assert.equal(updated.status, 200);
    const secondArtifact = updated.data.site;
    assert.equal(secondArtifact.state, 'stopped');
    assert.equal(secondArtifact.previousRelease, gitSite.activeRelease);
    checkFiles(secondArtifact.activeRelease, fixtures[1]);
    checkFiles(gitSite.activeRelease, fixtures[0]);
    // Wait for the actual server response close before releasing the in-flight callback.
    const deferred = () => {
      let resolve;
      const promise = new Promise((done) => {
        resolve = done;
      });
      return { promise, resolve };
    };
    const entered = deferred(),
      resume = deferred(),
      closed = deferred(),
      finished = deferred();
    const bounded = async (promise) => {
      let timer;
      try {
        return await Promise.race([
          promise,
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('Disconnect fixture timeout')), 5000);
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    };
    const observeClose = (req, res) => {
      if (req.headers['x-fixture-disconnect'] === '1') res.once('close', closed.resolve);
    };
    server.prependListener('request', observeClose);
    disconnect = { enter: entered.resolve, resume: resume.promise, finish: finished.resolve };
    const beforeDisconnect = readdirSync(releases).sort();
    const raw = JSON.stringify({
      ...fixtures[0].selection,
      digest: reviews[0].digest,
      expectedRelease: secondArtifact.activeRelease,
      expectedState: 'stopped',
    });
    const interrupted = request({
      hostname: '127.0.0.1',
      port,
      path: gitRoute + '/deploy-github',
      method: 'POST',
      headers: {
        host: '127.0.0.1:8787',
        connection: 'close',
        'x-pockethost-lan-proxy': '1',
        cookie,
        origin,
        'x-pockethost-intent': 'owned-sites',
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(raw),
        'x-fixture-disconnect': '1',
      },
    });
    interrupted.on('error', () => {});
    interrupted.end(raw);
    try {
      await bounded(entered.promise);
      interrupted.destroy();
      await bounded(closed.promise);
      resume.resolve();
      await bounded(finished.promise);
    } finally {
      interrupted.destroy();
      resume.resolve();
      disconnect = undefined;
      server.off('request', observeClose);
    }
    assert.equal(fleet.inspect(gitSite.id).activeRelease, secondArtifact.activeRelease);
    assert.deepEqual(readdirSync(releases).sort(), beforeDisconnect);
    checkFiles(secondArtifact.activeRelease, fixtures[1]);
    assert.equal(fleet.list().length, 2);
    assert.equal(artifactReads, 5);
    assert.equal(scratchRoots.length, 5);
    assert.ok(scratchRoots.every((scratch) => !existsSync(scratch)));
    assert.equal((await post(gitRoute + '/rollback', undefined)).status, 200);
    assert.equal(fleet.inspect(gitSite.id).activeRelease, gitSite.activeRelease);
    checkFiles(gitSite.activeRelease, fixtures[0]);
    assert.equal(
      (await call('/api/v1/panel-auth/logout', { method: 'POST', intent: 'panel-auth', data: {} }))
        .status,
      200,
    );
    assert.equal((await call(nodePath)).status, 401);
  } finally {
    try {
      if (fleet && site) {
        const observed = fleet.inspect(site);
        if (observed.state === 'running') await fleet.stop(site);
        safeCleanup = fleet.inspect(site).state === 'stopped';
      }
      if (server) await close(server);
    } catch (error) {
      safeCleanup = false;
      t.after(() => {
        throw error;
      });
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      if (safeCleanup) rmSync(root, { recursive: true, force: true });
    }
  }
});
