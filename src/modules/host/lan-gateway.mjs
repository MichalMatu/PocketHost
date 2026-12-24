import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { lookupHostedSite } from './site-fleet-proxy.mjs';
import { withoutPanelSetCookie } from './panel-auth-cookies.ts';
import { startNodeLanOrigins } from './node-lan-origin.mjs';
import { startPythonLanOrigins, configuredPythonLanContainer } from './python-lan-origin.ts';

const ADMIN_PORT = 18878;
const SITE_PORT = 18879;
const ADMIN_INTERNAL_PORT = 8787;

function numberOf(ip) {
  const bytes = ip.split('.').map(Number);
  if (bytes.length !== 4 || bytes.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    throw new Error('Invalid IPv4 address');
  }
  return (((bytes[0] << 24) >>> 0) + (bytes[1] << 16) + (bytes[2] << 8) + bytes[3]) >>> 0;
}

export function sameSubnet(remote, local, mask) {
  const address = remote?.startsWith('::ffff:') ? remote.slice(7) : remote;
  if (net.isIP(address) !== 4) return false;
  return (numberOf(address) & numberOf(mask)) === (numberOf(local) & numberOf(mask));
}

export function ownLanInterface(bind) {
  const octets = typeof bind === 'string' ? bind.split('.').map(Number) : [];
  const privateNetwork =
    octets[0] === 10 ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
    (octets[0] === 192 && octets[1] === 168);
  if (net.isIP(bind) !== 4 || !privateNetwork) {
    throw new Error('LAN gateway requires an exact non-loopback IPv4 address');
  }
  const matches = Object.values(os.networkInterfaces())
    .flat()
    .filter(
      (iface) => iface && iface.family === 'IPv4' && !iface.internal && iface.address === bind,
    );
  if (matches.length !== 1 || !matches[0].netmask || !sameSubnet(bind, bind, matches[0].netmask)) {
    throw new Error('LAN IPv4 address is not uniquely present on this host');
  }
  return matches[0].netmask;
}

function requestAllowed(request, bind, port, mask, admin) {
  if (!sameSubnet(request.socket.remoteAddress, bind, mask)) return 403;
  const host = bind + ':' + port;
  const origin = 'http://' + host;
  if (request.headers.host !== host) return 403;
  if (request.headers.origin && request.headers.origin !== origin) return 403;
  const fetchSite = request.headers['sec-fetch-site'];
  const isTopLevelNavigation =
    (request.method === 'GET' || request.method === 'HEAD') &&
    request.headers['sec-fetch-mode'] === 'navigate' &&
    request.headers['sec-fetch-dest'] === 'document' &&
    !request.headers.origin;
  if (
    !['none', 'same-origin', undefined].includes(fetchSite) &&
    !((fetchSite === 'same-site' || fetchSite === 'cross-site') && isTopLevelNavigation)
  )
    return 403;
  if (
    typeof request.url !== 'string' ||
    !request.url.startsWith('/') ||
    request.url.startsWith('//')
  ) {
    return 403;
  }
  if (!admin && !['GET', 'HEAD'].includes(request.method)) return 405;
  return 200;
}

/** Admin upgrades admit only the existing same-origin terminal and Vite browser
 * transports; upstream terminal session and Vite token checks remain authoritative. */
function supportedAdminUpgrade(request, bind, port) {
  const upgrade = request.headers.upgrade;
  if (
    request.method !== 'GET' ||
    typeof upgrade !== 'string' ||
    upgrade.toLowerCase() !== 'websocket' ||
    request.headers.origin !== 'http://' + bind + ':' + port
  )
    return false;
  const route = typeof request.url === 'string' ? request.url.split('?')[0] : '';
  if (route.startsWith('/terminal/')) {
    return (
      !route.includes('%') &&
      !route.includes('\\') &&
      !route.includes('//') &&
      !route.split('/').some((part) => part === '.' || part === '..')
    );
  }
  return (
    route === '/' && ['vite-hmr', 'vite-ping'].includes(request.headers['sec-websocket-protocol'])
  );
}

function rejected(response, status) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  if (status === 405) response.setHeader('Allow', 'GET, HEAD');
  response.writeHead(status);
  response.end();
}

export function upstreamHeaders(request, internalPort, localAdmin = false) {
  const headers = { ...request.headers };
  delete headers.authorization;
  delete headers['proxy-authorization'];
  // Agent-intent is accepted only from Termux loopback, not spoofed over LAN.
  delete headers['x-pockethost-agent-intent'];
  // Network binding changes originate only on the dedicated on-device admin path.
  if (!localAdmin) delete headers['x-pockethost-lan-bind'];
  // The upstream sees loopback as the peer. Always mark LAN-originated
  // requests so an opt-in DEV API cannot mistake them for local approvals.
  delete headers['x-pockethost-lan-proxy'];
  delete headers['x-pockethost-local-admin-proxy'];
  headers['x-pockethost-lan-proxy'] = '1';
  delete headers['x-forwarded-for'];
  delete headers.forwarded;
  headers.host = '127.0.0.1:' + internalPort;
  if (headers.origin) headers.origin = 'http://127.0.0.1:' + internalPort;
  return headers;
}

/**
 * Keep ordinary LAN routes on their short budget. The exact H3 admin
 * endpoint needs enough time for native apt transactions (up to 10 minutes);
 * no other admin endpoint inherits the extended timeout.
 */
export function upstreamTimeoutMs(requestPath, method = 'GET') {
  const route = requestPath?.split('?')[0];
  if (route === '/api/v1/termux-admin') {
    return method === 'POST' ? 610000 : method === 'GET' ? 30000 : 5000;
  }
  if (/^\/api\/v1\/(?:sites|node-projects|python-projects)\/named-publications$/.test(route ?? ''))
    return method === 'POST' ? 240000 : 30000;
  if (/^\/api\/v1\/(?:sites|node-projects|python-projects)\/named-zones$/.test(route ?? ''))
    return 30000;
  if (
    requestPath === route &&
    /^\/api\/v1\/(?:sites\/site|node-projects\/node|python-projects\/python)-[a-f0-9]{32}\/project-backups(?:\/[a-f0-9]{64}\/stage)?$/.test(
      route ?? '',
    )
  )
    return method === 'POST' ? 800000 : method === 'GET' ? 60000 : 5000;
  if (
    requestPath === route &&
    /^\/api\/v1\/(?:sites|node-projects|python-projects)\/project-backups$/.test(route ?? '')
  )
    return method === 'GET' ? 60000 : 5000;
  // A restored down-only unit must be discovered by runsvdir before success.
  // Match exact archive routes; leave unrelated request budgets unchanged.
  if (requestPath === route && typeof route === 'string') {
    const archive =
      /^\/api\/v1\/(node-projects\/node|python-projects\/python)-[a-f0-9]{32}\/(archive-revision|restore-archive|deletion-review|delete-archive|project-deletion-review|delete-project)$/.exec(
        route,
      );
    if (method === 'POST' && archive?.[2] === 'restore-archive') return 60000;
    if (
      /^\/api\/v1\/(node-projects\/node|python-projects\/python)-[a-f0-9]{32}\/releases\/r-[a-f0-9]{32}\/prune$/.test(
        route,
      )
    ) {
      if (method === 'GET') return 30000;
      if (method === 'DELETE') return 60000;
    }
    if (
      method === 'DELETE' &&
      (archive?.[2] === 'delete-archive' || archive?.[2] === 'delete-project')
    )
      return 60000;
    if (
      method === 'GET' &&
      (archive?.[2] === 'archive-revision' ||
        archive?.[2] === 'deletion-review' ||
        archive?.[2] === 'project-deletion-review' ||
        route === '/api/v1/python-projects/archived')
    )
      return 30000;
  }
  if (
    method === 'POST' &&
    (requestPath === '/api/v1/sites/import-github' ||
      /^\/api\/v1\/sites\/site-[a-f0-9]{32}\/deploy-github$/.test(requestPath))
  )
    return 90000;
  if (requestPath?.startsWith('/api/v1/sites')) return 30000;
  // Owner-approved Node installs, builds and runit lifecycle are longer than
  // the generic LAN 5s budget. No other API inherits these deadlines.
  if (route === '/api/v1/node-projects' || route?.startsWith('/api/v1/node-projects/')) {
    if (
      method === 'POST' &&
      (route === '/api/v1/node-projects/backup/export' ||
        route === '/api/v1/node-projects/backup/migration-export' ||
        route === '/api/v1/node-projects/backup/migration-restore')
    )
      return 610000;
    if (method === 'POST' && route === '/api/v1/node-projects/backup/delete') return 690000;
    if (method === 'POST' && /\/(?:install-dependencies|build)$/.test(route)) return 300000;
    if (method === 'POST' && /\/(?:deploy|rollback|start|stop|restart)$/.test(route)) return 60000;
    if (method === 'POST' && route === '/api/v1/node-projects/github/preview') return 90000;
    if (
      method === 'POST' &&
      /^\/api\/v1\/node-projects\/node-[a-f0-9]{32}\/stage-artifact$/.test(route)
    )
      return 90000;
    return 30000;
  }
  // Python import, preparation and runit operations have independent bounded
  // execution budgets. Extend only their exact HTTP routes and methods.
  if (requestPath === route && typeof route === 'string') {
    const root = '/api/v1/python-projects';
    const project =
      /^\/api\/v1\/python-projects\/python-[a-f0-9]{32}(?:\/(stage|prepare|provision|select|select-stored|start|stop|restart|rollback|releases|health|logs|publication|publish-public|unpublish-public)(?:\/(r-[a-f0-9]{32}))?)?$/.exec(
        route,
      );
    const action = project?.[1];
    const snapshot =
      /^\/api\/v1\/python-projects\/python-[a-f0-9]{32}\/snapshots(?:\/snapshot-[a-f0-9]{32}\/(verify|stage))?$/.exec(
        route,
      );
    if (snapshot && method === 'POST') return 60000;
    if (snapshot && !snapshot[1] && method === 'GET') return 30000;
    if (method === 'GET') {
      if (
        route === root ||
        route === root + '/' ||
        route === root + '/owner-session' ||
        route === root + '/publication' ||
        (project &&
          (!action ||
            action === 'releases' ||
            (['health', 'logs', 'publication'].includes(action) && !project[2])))
      )
        return 30000;
    }
    if (method === 'POST') {
      if (route === root || route === root + '/') return 30000;
      if (route === root + '/github/preview') return 270000;
      if (project && !project[2]) {
        if (action === 'stage') return 270000;
        // Three Python steps (315s each) plus optional npm install/build.
        if (action === 'prepare') return 1200000;
        if (action === 'provision' || action === 'select' || action === 'select-stored')
          return 180000;
        if (action === 'start' || action === 'restart') return 180000;
        if (action === 'stop' || action === 'rollback') return 60000;
        if (action === 'publish-public' || action === 'unpublish-public') return 30000;
      }
    }
  }
  // A direct user-triggered Shizuku command has its own bounded timeout,
  // independent of Android package and process telemetry.
  if (
    method === 'POST' &&
    (route === '/api/v1/shizuku/remote-shell/run' || route === '/api/v1/shizuku/action/run')
  )
    return 20000;
  // The local Companion may spend 3.5s checking Shizuku authorization plus
  // up to 15s reading packages. Preserve the UI's 25s request budget.
  // Never extend timeouts for commands, unrecognized paths or write methods.
  if (
    method === 'GET' &&
    (route === '/api/v1/shizuku/apps' ||
      route === '/api/v1/shizuku/app' ||
      route === '/api/v1/shizuku/system')
  ) {
    return 24000;
  }
  // The A8 Vite DEV server may take more than 5s to transform lazy React
  // modules. Extend only known development asset GET/HEAD paths; never API
  // writes or unrelated requests. This changes timeouts, not access policy.
  if (
    (method === 'GET' || method === 'HEAD') &&
    /^(?:\/src\/|\/@vite\/|\/@id\/|\/@fs\/|\/node_modules\/\.vite\/deps\/)/.test(route ?? '')
  )
    return 20000;
  return route === '/api/v1/observability' ? 25000 : 5000;
}

/**
 * Keep API, HTML, hosted content and unknown paths uncached. For known Vite
 * DEV module assets only, allow the browser to store and revalidate ETags.
 * The LAN is still trusted/private; this does not enable public caching.
 */
export function gatewayCacheControl(requestPath, method, admin) {
  const route = typeof requestPath === 'string' ? requestPath.split('?')[0] : '';
  const viteAsset =
    admin &&
    (method === 'GET' || method === 'HEAD') &&
    /^(?:\/src\/|\/@vite\/|\/@id\/|\/node_modules\/\.vite\/deps\/)/.test(route);
  return viteAsset ? 'private, no-cache' : 'no-store';
}

/** On the shared read-only static origin, permit fetch only under the verified
 * site (or archived release) prefix. Never use 'self' for this multi-site origin.
 * Do not change any other directive, response, public entry or admin endpoint.
 */
export function scopeStaticAssetConnections(policy, bind, port, requestPath) {
  if (
    typeof policy !== 'string' ||
    net.isIP(bind) !== 4 ||
    port !== SITE_PORT ||
    typeof requestPath !== 'string'
  )
    return policy;
  const parsed = /^\/h2\/(site-[a-f0-9]{32})(?:\/([^?#]*))?(?:\?[^#]*)?$/.exec(requestPath);
  if (!parsed) return policy;
  const subpath = parsed[2] ?? '';
  const archive = /^__versions\/(r-[a-f0-9]{32})(?:\/|$)/.exec(subpath);
  if (subpath.startsWith('__versions') && !archive) return policy;
  const prefix = '/h2/' + parsed[1] + '/' + (archive ? '__versions/' + archive[1] + '/' : '');
  const directives = policy.split(';');
  const indices = directives
    .map((value, index) => (/^\s*connect-src\b/i.test(value) ? index : -1))
    .filter((index) => index >= 0);
  if (indices.length !== 1 || directives[indices[0]].trim() !== "connect-src 'none'") return policy;
  // The host and port are the already-verified gateway listener, not forwarded headers.
  // The trailing slash is a CSP path prefix; sibling site identifiers do not match.
  directives[indices[0]] = ' connect-src http://' + bind + ':' + port + prefix;
  return directives.join(';');
}

export function createGateway({ bind, mask, admin, port, testUpstreamPort, localAdmin = false }) {
  if (localAdmin && (!admin || bind !== '127.0.0.2' || mask !== '255.0.0.0'))
    throw new Error('Invalid local admin gateway');
  const upstreamPort = testUpstreamPort ?? (admin ? ADMIN_INTERNAL_PORT : null);
  function adminHeaders(request) {
    const headers = upstreamHeaders(request, upstreamPort, localAdmin);
    if (localAdmin) {
      delete headers['x-pockethost-lan-proxy'];
      headers['x-pockethost-local-admin-proxy'] = '1';
    }
    return headers;
  }
  const server = http.createServer((request, response) => {
    const status = requestAllowed(request, bind, port || server.address()?.port, mask, admin);
    if (status !== 200) {
      rejected(response, status);
      return;
    }
    // Session-local health acknowledgement; never proxies a management API,
    // never reveals or mutates any host state.
    if (request.method === 'GET' && request.url === '/.well-known/pockethost-lan-health') {
      response.writeHead(204, {
        'Cache-Control': 'no-store',
        'X-PocketHost-Lan-Gateway': localAdmin ? 'owned-local-admin' : 'owned',
      });
      response.end();
      return;
    }
    // Site H2 views share the existing GET-only site gateway, never the admin origin.
    // Never relay to a port discovered from a request or stale ownership record.
    const h2 = !admin && request.url?.startsWith('/h2/');
    const hosted = h2 ? lookupHostedSite(request.url) : null;
    if (h2 && !hosted) {
      rejected(response, 404);
      return;
    }
    const destination = hosted?.port ?? upstreamPort;
    if (destination === null) {
      rejected(response, 404);
      return;
    }
    const headers = admin ? adminHeaders(request) : { host: '127.0.0.1:' + destination };
    const upstream = http.request(
      {
        host: '127.0.0.1',
        port: destination,
        path: hosted?.path ?? request.url,
        method: request.method,
        headers,
        timeout: upstreamTimeoutMs(request.url, request.method),
      },
      (upstreamResponse) => {
        const responseHeaders = { ...upstreamResponse.headers };
        if (!admin) {
          const cookies = withoutPanelSetCookie(responseHeaders['set-cookie']);
          if (cookies) responseHeaders['set-cookie'] = cookies;
          else delete responseHeaders['set-cookie'];
          if (
            hosted &&
            upstreamResponse.statusCode === 200 &&
            typeof responseHeaders['content-type'] === 'string' &&
            responseHeaders['content-type'].startsWith('text/html') &&
            typeof responseHeaders['content-security-policy'] === 'string'
          ) {
            responseHeaders['content-security-policy'] = scopeStaticAssetConnections(
              responseHeaders['content-security-policy'],
              bind,
              port || server.address()?.port,
              request.url,
            );
          }
        }
        response.writeHead(upstreamResponse.statusCode ?? 502, {
          ...responseHeaders,
          'cache-control': gatewayCacheControl(request.url, request.method, admin),
        });
        upstreamResponse.pipe(response);
      },
    );
    upstream.on('timeout', () => upstream.destroy());
    upstream.on('error', () => {
      if (!response.headersSent) rejected(response, 502);
      else response.destroy();
    });
    request.pipe(upstream);
  });
  server.on('upgrade', (request, socket, head) => {
    if (
      !admin ||
      requestAllowed(request, bind, port || server.address()?.port, mask, admin) !== 200 ||
      !supportedAdminUpgrade(request, bind, port || server.address()?.port)
    ) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    const headers = adminHeaders(request);
    const upstream = net.connect(upstreamPort, '127.0.0.1');
    upstream.once('connect', () => {
      const lines = ['GET ' + request.url + ' HTTP/1.1'];
      for (const [key, value] of Object.entries(headers)) {
        if (typeof value === 'string') lines.push(key + ': ' + value);
        else if (Array.isArray(value)) for (const v of value) lines.push(key + ': ' + v);
      }
      upstream.write(lines.join('\r\n') + '\r\n\r\n');
      if (head.length) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
    upstream.once('error', () => socket.destroy());
    socket.once('error', () => upstream.destroy());
  });
  server.on('clientError', (_err, socket) => socket.destroy());
  return server;
}

/** Dedicated browser hostname without a new service or a public listener. */
export async function startLocalAdminGateway(port = ADMIN_INTERNAL_PORT) {
  const bind = '127.0.0.2';
  const server = createGateway({
    bind,
    mask: '255.0.0.0',
    admin: true,
    port,
    testUpstreamPort: port,
    localAdmin: true,
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, bind, () => {
      server.off('error', reject);
      resolve();
    });
  });
  return {
    close() {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

export async function startLanGateway(bind, { registerSignals = true } = {}) {
  const mask = ownLanInterface(bind);
  const admin = createGateway({ bind, mask, admin: true, port: ADMIN_PORT });
  const site = createGateway({ bind, mask, admin: false, port: SITE_PORT });
  async function listen(server, port) {
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, bind, () => {
        server.removeListener('error', reject);
        resolve();
      });
    });
  }
  await listen(admin, ADMIN_PORT);
  try {
    await listen(site, SITE_PORT);
  } catch (error) {
    await new Promise((resolve) => admin.close(resolve));
    throw error;
  }
  const nodeOrigins =
    process.env.POCKETHOST_ENABLE_NODE_RUNTIME_DEV === '1' &&
    process.env.POCKETHOST_NODE_ACCESS_MODE === 'trusted-lan'
      ? await startNodeLanOrigins({
          bind,
          allowRequest: (request, port) => requestAllowed(request, bind, port, mask, true),
        })
      : null;
  const pythonContainer = configuredPythonLanContainer(process.env);
  const pythonOrigins = pythonContainer
    ? await startPythonLanOrigins({
        bind,
        container: pythonContainer,
        allowRequest: (request, port) => requestAllowed(request, bind, port, mask, true),
      })
    : null;
  let closed = false;
  async function close() {
    if (closed) return;
    closed = true;
    process.removeListener('SIGTERM', shutdown);
    process.removeListener('SIGINT', shutdown);
    await nodeOrigins?.close();
    await pythonOrigins?.close();
    await Promise.all(
      [admin, site].map(
        (listener) =>
          new Promise((resolve) => {
            listener.closeAllConnections?.();
            listener.close(() => resolve());
          }),
      ),
    );
  }
  function shutdown() {
    void close();
  }
  if (registerSignals) {
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
  }
  return {
    admin,
    site,
    close,
    adminUrl: 'http://' + bind + ':' + ADMIN_PORT + '/',
    siteUrl: 'http://' + bind + ':' + SITE_PORT + '/',
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const bind = process.env.POCKETHOST_LAN_BIND;
  try {
    const gateway = await startLanGateway(bind);
    console.log(
      JSON.stringify({ state: 'running', admin: gateway.adminUrl, site: gateway.siteUrl }),
    );
  } catch (error) {
    console.error('LAN gateway refused startup: ' + error.message);
    process.exitCode = 1;
  }
}
