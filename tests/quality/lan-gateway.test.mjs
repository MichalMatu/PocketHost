import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import test from 'node:test';
import {
  createGateway,
  ownLanInterface,
  sameSubnet,
  upstreamTimeoutMs,
  upstreamHeaders,
} from '../../src/modules/host/lan-gateway.mjs';

const bind = '127.0.0.1';
const mask = '255.0.0.0';

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, bind, resolve);
  });
  return server.address().port;
}

async function close(server) {
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
}

async function requestWithHeaders(port, headers, method = 'GET') {
  return new Promise((resolve, reject) => {
    const request = httpRequest(
      { hostname: bind, port, path: '/', method, headers },
      (response) => {
        response.resume();
        response.once('end', () => resolve(response.statusCode));
      },
    );
    request.once('error', reject);
    request.end();
  });
}

test('only the fixed read-only O1 snapshot gets a bounded extended LAN upstream deadline', () => {
  assert.equal(upstreamTimeoutMs('/api/v1/observability'), 25000);
  assert.equal(upstreamTimeoutMs('/api/v1/observability?refresh=1'), 25000);
  for (const route of [
    '/api/v1/host/snapshot',
    '/api/v1/network-access',
    '/api/v1/owned-site',
    '/api/v1/observability/unexpected',
    '/',
    undefined,
  ]) {
    assert.equal(upstreamTimeoutMs(route), 5000);
  }
});

test('A8 Vite lazy module GET/HEAD receives a bounded DEV asset timeout only', () => {
  for (const uri of [
    '/src/app/projects/page.tsx',
    '/src/app/projects/page.tsx?t=1795129380',
    '/src/index.css',
    '/@vite/client',
    '/@id/__x00__react-router-dom',
    '/@fs/data/data/com.termux/files/home/Projects/PocketHost-A8-DEV/apps/admin/src/App.tsx',
    '/node_modules/.vite/deps/react.js?v=123',
  ]) {
    assert.equal(upstreamTimeoutMs(uri, 'GET'), 20000, uri);
    assert.equal(upstreamTimeoutMs(uri, 'HEAD'), 20000, uri);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      assert.equal(upstreamTimeoutMs(uri, method), 5000, method + ' ' + uri);
    }
  }
  for (const uri of [
    '/src',
    '/src-other/bad',
    '/@vite-malicious/',
    '/node_modules/.vite/raw',
    '/api/v1/host/snapshot',
    '/api/v1/network-access',
    '/dashboard',
    '/projects',
    '/random/src/app/projects/page.tsx',
  ]) {
    assert.equal(upstreamTimeoutMs(uri, 'GET'), 5000, uri);
  }
});

test('Node owner LAN API has scoped deadlines without opening unrelated routes', () => {
  assert.equal(upstreamTimeoutMs('/api/v1/node-projects', 'GET'), 30000);
  assert.equal(upstreamTimeoutMs('/api/v1/node-projects/owner-session', 'GET'), 30000);
  assert.equal(upstreamTimeoutMs('/api/v1/node-projects/node-123/health', 'GET'), 30000);
  assert.equal(
    upstreamTimeoutMs('/api/v1/node-projects/node-123/install-dependencies', 'POST'),
    300000,
  );
  assert.equal(upstreamTimeoutMs('/api/v1/node-projects/node-123/build', 'POST'), 300000);
  assert.equal(upstreamTimeoutMs('/api/v1/node-projects/node-123/deploy', 'POST'), 60000);
  assert.equal(upstreamTimeoutMs('/api/v1/node-projects/node-123/rollback', 'POST'), 60000);
  assert.equal(upstreamTimeoutMs('/api/v1/node-projects/github/preview', 'POST'), 90000);
  for (const route of ['migration-export', 'migration-restore']) {
    const uri = '/api/v1/node-projects/backup/' + route;
    assert.equal(upstreamTimeoutMs(uri, 'POST'), 610000);
    assert.equal(upstreamTimeoutMs(uri, 'GET'), 30000);
  }
  assert.equal(upstreamTimeoutMs('/api/v1/node-projects/backup/migration-other', 'POST'), 30000);
  assert.equal(upstreamTimeoutMs('/api/v1/node-projects-other', 'POST'), 5000);
  assert.equal(upstreamTimeoutMs('/api/v1/sites', 'GET'), 30000);
  assert.equal(upstreamTimeoutMs('/api/v1/sites/import-github', 'POST'), 90000);
  const githubUpdate = '/api/v1/sites/site-' + 'a'.repeat(32) + '/deploy-github';
  assert.equal(upstreamTimeoutMs(githubUpdate, 'POST'), 90000);
  assert.equal(upstreamTimeoutMs(githubUpdate, 'GET'), 30000);
  assert.equal(upstreamTimeoutMs(githubUpdate + '?extra=1', 'POST'), 30000);
  assert.equal(upstreamTimeoutMs('/api/v1/sites/import-github', 'GET'), 30000);
  assert.equal(upstreamTimeoutMs('/api/v1/sites/import-github?extra=1', 'POST'), 30000);
});

test('Python LAN deadlines match the reviewed API operations without broadening other routes', () => {
  const root = '/api/v1/python-projects';
  const project = root + '/python-' + 'a'.repeat(32);
  const release = project + '/releases/r-' + 'b'.repeat(32);
  for (const uri of [
    root,
    root + '/',
    root + '/owner-session',
    root + '/publication',
    project,
    project + '/publication',
    project + '/releases',
    release,
  ])
    assert.equal(upstreamTimeoutMs(uri), 30000, uri);
  assert.equal(upstreamTimeoutMs(root + '/github/preview', 'POST'), 270000);
  for (const [action, deadline] of [
    ['stage', 270000],
    ['prepare', 1200000],
    ['provision', 180000],
    ['select', 180000],
    ['start', 180000],
    ['restart', 180000],
    ['stop', 60000],
    ['rollback', 60000],
    ['publish-public', 30000],
    ['unpublish-public', 30000],
  ]) {
    const uri = project + '/' + action;
    assert.equal(upstreamTimeoutMs(uri, 'POST'), deadline, uri);
    for (const method of ['GET', 'HEAD', 'PUT', 'DELETE'])
      assert.equal(upstreamTimeoutMs(uri, method), 5000, method + ' ' + uri);
    assert.equal(upstreamTimeoutMs(uri + '?unexpected=1', 'POST'), 5000);
    assert.equal(upstreamTimeoutMs(uri + '/r-' + 'b'.repeat(32), 'POST'), 5000);
  }
  for (const uri of [
    root + '-other',
    root + '/python-123/prepare',
    project + '/unknown',
    root + '/github/unknown',
    release,
  ])
    assert.equal(upstreamTimeoutMs(uri, 'POST'), 5000, uri);
});

test('H3 admin LAN timeout is long only for its exact typed endpoint', () => {
  assert.equal(upstreamTimeoutMs('/api/v1/termux-admin?mode=packages', 'GET'), 30000);
  assert.equal(upstreamTimeoutMs('/api/v1/termux-admin', 'POST'), 610000);
  assert.equal(upstreamTimeoutMs('/api/v1/termux-admin?mode=files', 'POST'), 610000);
  assert.equal(upstreamTimeoutMs('/api/v1/termux-admin/unexpected', 'POST'), 5000);
  assert.equal(upstreamTimeoutMs('/api/v1/termux-tools', 'POST'), 5000);
  assert.equal(upstreamTimeoutMs('/api/v1/observability', 'POST'), 25000);
  assert.equal(upstreamTimeoutMs('/api/v1/termux-admin', 'PUT'), 5000);
});

test('Shizuku GET-only inventory routes receive bounded native-aware LAN deadlines', () => {
  for (const route of ['/api/v1/shizuku/apps', '/api/v1/shizuku/app', '/api/v1/shizuku/system']) {
    assert.equal(upstreamTimeoutMs(route), 24000);
    assert.equal(upstreamTimeoutMs(route + '?package=com.example.app'), 24000);
    for (const method of ['POST', 'PUT', 'DELETE', 'HEAD']) {
      assert.equal(upstreamTimeoutMs(route, method), 5000);
    }
  }
  for (const route of [
    '/api/v1/shizuku/status',
    '/api/v1/shizuku/apps/unknown',
    '/api/v1/shizuku/system/unknown',
    '/api/v1/shizuku/app/unknown',
    '/api/v1/shizuku/shell',
  ]) {
    assert.equal(upstreamTimeoutMs(route), 5000);
  }
});

test('direct Android shell has one POST-only LAN timeout exception', () => {
  assert.equal(upstreamTimeoutMs('/api/v1/shizuku/remote-shell/run', 'POST'), 20000);
  assert.equal(upstreamTimeoutMs('/api/v1/shizuku/remote-shell/run?request=1', 'POST'), 20000);
  assert.equal(upstreamTimeoutMs('/api/v1/shizuku/remote-shell/run', 'GET'), 5000);
  assert.equal(upstreamTimeoutMs('/api/v1/shizuku/remote-shell/run', 'DELETE'), 5000);
  assert.equal(upstreamTimeoutMs('/api/v1/shizuku/remote-shell/submit', 'POST'), 5000);
  assert.equal(upstreamTimeoutMs('/api/v1/shizuku/remote-shell/poll', 'POST'), 5000);
});

test('LAN remains exact RFC1918 address only; same subnet and no public bind', () => {
  assert.equal(sameSubnet('192.168.10.12', '192.168.10.2', '255.255.255.0'), true);
  assert.equal(sameSubnet('::ffff:192.168.10.13', '192.168.10.2', '255.255.255.0'), true);
  assert.equal(sameSubnet('192.168.11.12', '192.168.10.2', '255.255.255.0'), false);
  assert.equal(sameSubnet('2001:db8::1', '192.168.10.2', '255.255.255.0'), false);
  assert.throws(() => ownLanInterface('0.0.0.0'), /requires an exact/);
  assert.throws(() => ownLanInterface('127.0.0.1'), /requires an exact/);
  assert.throws(() => ownLanInterface('8.8.8.8'), /requires an exact/);
});

test('LAN admin opens without login but rejects foreign Host, Origin and cross-site requests', async () => {
  const backend = createServer((request, response) => {
    response.setHeader('Content-Type', 'application/json');
    response.end(
      JSON.stringify({
        method: request.method,
        path: request.url,
        host: request.headers.host,
        origin: request.headers.origin ?? null,
        authorizationForwarded: !!request.headers.authorization,
        intent: request.headers['x-pockethost-intent'] ?? null,
        agentIntent: request.headers['x-pockethost-agent-intent'] ?? null,
        localAdmin: request.headers['x-pockethost-local-admin-proxy'] ?? null,
      }),
    );
  });
  const upstream = await listen(backend);
  const gateway = createGateway({
    bind,
    mask,
    admin: true,
    port: 0,
    testUpstreamPort: upstream,
  });
  try {
    const port = await listen(gateway);
    const url = 'http://' + bind + ':' + port;
    const request = (route = '/', options = {}) => fetch(url + route, options);
    const health = await request('/.well-known/pockethost-lan-health');
    assert.equal(health.status, 204);
    assert.equal(health.headers.get('x-pockethost-lan-gateway'), 'owned');
    let response = await request('/dashboard');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('www-authenticate'), null);
    let body = await response.json();
    assert.equal(body.host, '127.0.0.1:' + upstream);
    assert.equal(body.authorizationForwarded, false);
    assert.equal(body.path, '/dashboard');
    response = await request('/', { headers: { Authorization: 'Basic should-not-be-needed' } });
    assert.equal(response.status, 200);
    body = await response.json();
    assert.equal(body.authorizationForwarded, false);
    response = await request('/api/v1/termux-admin?mode=agent-capabilities', {
      headers: {
        'X-PocketHost-Agent-Intent': 'termux-owner-agent',
        'X-PocketHost-Local-Admin-Proxy': '1',
      },
    });
    assert.equal(response.status, 200);
    body = await response.json();
    assert.equal(
      body.agentIntent,
      null,
      'LAN headers may not impersonate the on-device Local Agent',
    );
    assert.equal(body.localAdmin, null);
    assert.equal(await requestWithHeaders(port, { Host: 'evil.example' }), 403);
    assert.equal(
      await requestWithHeaders(port, {
        Host: '127.0.0.1:' + port,
        'Sec-Fetch-Site': 'cross-site',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Dest': 'document',
      }),
      200,
    );
    assert.equal(
      await requestWithHeaders(
        port,
        {
          Host: '127.0.0.1:' + port,
          'Sec-Fetch-Site': 'cross-site',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Dest': 'document',
        },
        'POST',
      ),
      403,
    );
    assert.equal((await request('/', { headers: { Origin: 'http://evil.example' } })).status, 403);
    assert.equal((await request('/', { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
    response = await request('/api/v1/sites', {
      method: 'POST',
      headers: {
        Origin: url,
        'X-PocketHost-Intent': 'owned-sites',
        'Content-Length': '0',
      },
    });
    assert.equal(response.status, 200);
    body = await response.json();
    assert.equal(body.origin, 'http://127.0.0.1:' + upstream);
    assert.equal(body.intent, 'owned-sites');
    assert.equal(body.authorizationForwarded, false);
  } finally {
    await close(gateway);
    await close(backend);
  }
});

test('LAN site gateway remains read-only GET and HEAD and rejects foreign origins', async () => {
  const backend = createServer((request, response) => {
    assert.equal(request.headers.cookie, undefined);
    response.setHeader('Set-Cookie', ['site=ok; Path=/', 'pockethost_panel_session=fixture']);
    response.end('First local site');
  });
  const upstream = await listen(backend);
  const gateway = createGateway({
    bind,
    mask,
    admin: false,
    port: 0,
    testUpstreamPort: upstream,
  });
  try {
    const port = await listen(gateway);
    const url = 'http://127.0.0.1:' + port;
    const health = await fetch(url + '/.well-known/pockethost-lan-health');
    assert.equal(health.status, 204);
    assert.equal(health.headers.get('x-pockethost-lan-gateway'), 'owned');
    const response = await fetch(url, {
      headers: { Cookie: 'pockethost_panel_session=' + 'a'.repeat(64) },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(response.headers.getSetCookie(), ['site=ok; Path=/']);
    assert.match(await response.text(), /First local site/);
    assert.equal((await fetch(url, { method: 'HEAD' })).status, 200);
    assert.equal((await fetch(url, { method: 'POST' })).status, 405);
    assert.equal(
      await requestWithHeaders(port, {
        Host: '127.0.0.1:' + port,
        'Sec-Fetch-Site': 'same-site',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Dest': 'document',
      }),
      200,
    );
    assert.equal(
      await requestWithHeaders(port, {
        Host: '127.0.0.1:' + port,
        'Sec-Fetch-Site': 'cross-site',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Dest': 'document',
      }),
      200,
    );
    assert.equal(
      await requestWithHeaders(port, {
        Host: '127.0.0.1:' + port,
        'Sec-Fetch-Site': 'cross-site',
      }),
      403,
    );
    assert.equal((await fetch(url, { headers: { Origin: 'http://evil.example' } })).status, 403);
  } finally {
    await close(gateway);
    await close(backend);
  }
});

test('production site gateway retains health but has no legacy Demo fallback', async () => {
  const gateway = createGateway({ bind, mask, admin: false, port: 0 });
  try {
    const port = await listen(gateway);
    const url = 'http://127.0.0.1:' + port;
    assert.equal((await fetch(url + '/.well-known/pockethost-lan-health')).status, 204);
    assert.equal((await fetch(url + '/')).status, 404);
    assert.equal((await fetch(url + '/unknown', { method: 'HEAD' })).status, 404);
    assert.equal((await fetch(url + '/h2/not-a-site/')).status, 404);
    assert.equal((await fetch(url + '/', { method: 'POST' })).status, 405);
  } finally {
    await close(gateway);
  }
});

test('Node Hosting mutations are marked as LAN-origin even after Host/Origin rewrite', () => {
  const result = upstreamHeaders(
    {
      headers: {
        host: '192.168.1.20:18878',
        origin: 'http://192.168.1.20:18878',
        'x-pockethost-lan-proxy': '0',
        'x-pockethost-intent': 'owned-node-project',
        'x-pockethost-lan-bind': '10.23.1.5',
        authorization: 'Bearer secret',
      },
    },
    8787,
  );
  assert.equal(result['x-pockethost-lan-proxy'], '1');
  assert.equal(result.host, '127.0.0.1:8787');
  assert.equal(result.origin, 'http://127.0.0.1:8787');
  assert.equal(result.authorization, undefined);
  assert.equal(result['x-pockethost-lan-bind'], undefined);
});

test('Python snapshot LAN deadlines are limited to exact supported routes', () => {
  const root = '/api/v1/python-projects/python-' + 'a'.repeat(32) + '/snapshots';
  const snapshot = root + '/snapshot-' + 'b'.repeat(32);
  assert.equal(upstreamTimeoutMs(root, 'GET'), 30000);
  assert.equal(upstreamTimeoutMs(root, 'POST'), 60000);
  for (const action of ['verify', 'stage']) {
    assert.equal(upstreamTimeoutMs(snapshot + '/' + action, 'POST'), 60000);
    assert.equal(upstreamTimeoutMs(snapshot + '/' + action, 'GET'), 5000);
  }
  assert.equal(upstreamTimeoutMs(snapshot + '/restore', 'POST'), 5000);
  assert.equal(upstreamTimeoutMs(root + '/unknown', 'POST'), 5000);
  assert.equal(upstreamTimeoutMs(root, 'DELETE'), 5000);
});

test('dedicated local admin origin marks only its own requests and retains canonical upstream host', async () => {
  const backend = createServer((request, response) => {
    response.end(
      JSON.stringify({
        lan: request.headers['x-pockethost-lan-proxy'] ?? null,
        local: request.headers['x-pockethost-local-admin-proxy'] ?? null,
        bind: request.headers['x-pockethost-lan-bind'] ?? null,
        host: request.headers.host,
      }),
    );
  });
  const upstream = await listen(backend);
  const local = createGateway({
    bind: '127.0.0.2',
    mask: '255.0.0.0',
    admin: true,
    port: 0,
    testUpstreamPort: upstream,
    localAdmin: true,
  });
  try {
    await new Promise((resolve, reject) => {
      local.once('error', reject);
      local.listen(0, '127.0.0.2', resolve);
    });
    const origin = 'http://127.0.0.2:' + local.address().port;
    const health = await fetch(origin + '/.well-known/pockethost-lan-health');
    assert.equal(health.headers.get('x-pockethost-lan-gateway'), 'owned-local-admin');
    const response = await fetch(origin + '/api/v1/test', {
      headers: {
        'X-PocketHost-Lan-Proxy': '1',
        'X-PocketHost-Local-Admin-Proxy': 'fake',
        'X-PocketHost-Lan-Bind': '192.168.0.100',
      },
    });
    assert.deepEqual(await response.json(), {
      lan: null,
      local: '1',
      bind: '192.168.0.100',
      host: '127.0.0.1:' + upstream,
    });
  } finally {
    await close(local);
    await close(backend);
  }
});

test('archive restore LAN deadlines cover bounded supervisor discovery on exact routes', () => {
  for (const kind of ['node', 'python']) {
    const project = '/api/v1/' + kind + '-projects/' + kind + '-' + 'a'.repeat(32);
    assert.equal(upstreamTimeoutMs(project + '/restore-archive', 'POST'), 60000);
    assert.equal(upstreamTimeoutMs(project + '/archive-revision', 'GET'), 30000);
    assert.equal(upstreamTimeoutMs(project + '/deletion-review', 'GET'), 30000);
    assert.equal(upstreamTimeoutMs(project + '/delete-archive', 'DELETE'), 60000);
    assert.equal(upstreamTimeoutMs(project + '/project-deletion-review', 'GET'), 30000);
    assert.equal(upstreamTimeoutMs(project + '/delete-project', 'DELETE'), 60000);
    const prune = project + '/releases/r-' + 'b'.repeat(32) + '/prune';
    assert.equal(upstreamTimeoutMs(prune, 'GET'), 30000);
    assert.equal(upstreamTimeoutMs(prune, 'DELETE'), 60000);
    assert.notEqual(upstreamTimeoutMs(prune, 'POST'), 60000);
    assert.notEqual(upstreamTimeoutMs(prune + '/extra', 'DELETE'), 60000);
    assert.notEqual(upstreamTimeoutMs(prune + '?extra=1', 'DELETE'), 60000);
    assert.notEqual(upstreamTimeoutMs(project + '/delete-project', 'POST'), 60000);
    assert.notEqual(upstreamTimeoutMs(project + '/delete-archive/extra', 'DELETE'), 60000);
    assert.notEqual(upstreamTimeoutMs(project + '/delete-archive', 'POST'), 60000);
    assert.notEqual(upstreamTimeoutMs(project + '/restore-archive/extra', 'POST'), 60000);
    assert.notEqual(upstreamTimeoutMs(project + '/restore-archive', 'GET'), 60000);
  }
  assert.equal(upstreamTimeoutMs('/api/v1/python-projects/archived', 'GET'), 30000);
});

test('fresh LAN navigation revalidates chooser modules across panel revisions', async () => {
  const page = '/hosting/new';
  const modulePath = '/src/app/hosting/add-project-page.tsx';
  let label = 'Add application';
  let etag = 'W/"chooser-v1"';
  const upstreamServer = createServer((request, response) => {
    if (request.url === page) {
      response.writeHead(200, {
        'Content-Type': 'text/html',
        'Cache-Control': 'public, max-age=86400',
      });
      return response.end('<script type="module" src="' + modulePath + '"></script>');
    }
    assert.equal(request.url, modulePath);
    response.writeHead(request.headers['if-none-match'] === etag ? 304 : 200, {
      'Content-Type': 'application/javascript',
      'Cache-Control': 'public, max-age=86400',
      ETag: etag,
    });
    response.end(JSON.stringify(label));
  });
  const upstreamPort = await listen(upstreamServer);
  const gateway = createGateway({
    bind,
    mask,
    admin: true,
    port: 0,
    testUpstreamPort: upstreamPort,
  });
  try {
    const port = await listen(gateway);
    const origin = 'http://' + bind + ':' + port;
    const initialPage = await fetch(origin + page);
    assert.equal(initialPage.status, 200);
    assert.equal(initialPage.headers.get('cache-control'), 'no-store');
    assert.match(await initialPage.text(), /add-project-page/);
    const first = await fetch(origin + modulePath);
    assert.equal(await first.json(), 'Add application');
    assert.equal(first.headers.get('cache-control'), 'private, no-cache');
    const previous = first.headers.get('etag');
    assert.equal(previous, etag);

    label = 'Add Node.js application';
    etag = 'W/"chooser-v2"';
    const refreshedPage = await fetch(origin + page);
    assert.equal(refreshedPage.headers.get('cache-control'), 'no-store');
    await refreshedPage.text();
    const refreshed = await fetch(origin + modulePath, { headers: { 'If-None-Match': previous } });
    assert.equal(refreshed.status, 200);
    assert.equal(refreshed.headers.get('etag'), etag);
    assert.equal(await refreshed.json(), 'Add Node.js application');
    const current = await fetch(origin + modulePath, { headers: { 'If-None-Match': etag } });
    assert.equal(current.status, 304);
    assert.equal(current.headers.get('cache-control'), 'private, no-cache');
  } finally {
    await close(gateway);
    await close(upstreamServer);
  }
});
