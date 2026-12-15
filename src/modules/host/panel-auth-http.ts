import { lstatSync, realpathSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import type { PanelAuth } from './panel-auth.ts';
import { panelApprovalCode, type PanelApproval } from './panel-auth-approval.ts';
import { validPanelPassword } from './panel-account.ts';
import { panelSessionCookies, readPanelSessionCookie } from './panel-auth-cookies.ts';

const API = '/api/v1/panel-auth';
const OWNER_REQUESTS = new WeakSet<IncomingMessage>();

/** Process-local owner authority: verified session or explicit private development mode. */
export function hasPanelOwnerSession(request: IncomingMessage) {
  return OWNER_REQUESTS.has(request);
}

function route(raw: string | undefined) {
  if (!raw?.startsWith('/') || raw.startsWith('//')) return null;
  const path = raw.split('?')[0] ?? '';
  if (
    path.includes('\\') ||
    path.includes('%') ||
    path.includes('//') ||
    path.split('/').some((part) => part === '.' || part === '..') ||
    Array.from(path).some((char) => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127)
  )
    return null;
  return path;
}

const SHELL = new Set([
  '/',
  '/host',
  '/observability',
  '/shizuku',
  '/phone-settings',
  '/termux',
  '/termux/diagnostics',
  '/termux/diagnostics/processes',
  '/system',
  '/packages',
  '/files',
  '/github',
  '/local-agent',
  '/security',
  '/archives',
  '/project-backups',
  '/backups',
  '/terminal',
  '/agents',
  '/hosting',
  '/hosting/new',
  '/sites',
  '/sites/new',
  '/deployments',
  '/projects',
  '/projects/new',
  '/projects/backups',
  '/projects/diagnostics',
  '/runtime-logs',
  '/dashboard',
  '/settings/network',
  '/settings/platform',
  '/settings/appearance',
]);
const BOOT_ASSETS = new Set([
  '/@vite/client',
  '/node_modules/vite/dist/client/env.mjs',
  '/@react-refresh',
  '/favicon.png',
  '/favicon-dark.png',
]);
// These reviewed, browser-safe contracts are imported by the admin frontend
// from outside its Vite root. Admit their exact repository paths only.
export const PANEL_SHARED_BROWSER_FILES = [
  'node-runtime-config.ts',
  'node-dependency-plan.ts',
  'node-sqlite-studio.ts',
  'python-runtime-selection.ts',
  'python-source-plan.ts',
  'python-data-selection.ts',
].map((name) => fileURLToPath(new URL('../../shared/' + name, import.meta.url)));

const SHARED_BROWSER_ASSETS = new Set(PANEL_SHARED_BROWSER_FILES.map((file) => '/@fs' + file));

function sharedBrowserAsset(path: string) {
  if (!SHARED_BROWSER_ASSETS.has(path)) return false;
  const file = path.slice('/@fs'.length);
  try {
    return lstatSync(file).isFile() && realpathSync(file) === file;
  } catch {
    return false;
  }
}

function anonymousShell(path: string, method: string | undefined) {
  if (method !== 'GET' && method !== 'HEAD') return false;
  return (
    SHELL.has(path) ||
    /^\/(?:services|sites|projects)\/[A-Za-z0-9_-]+$/.test(path) ||
    BOOT_ASSETS.has(path) ||
    sharedBrowserAsset(path) ||
    /^\/src\/[A-Za-z0-9_./-]+\.(?:tsx?|jsx?|css|svg|png|woff2?)$/.test(path) ||
    // Vite flattens scoped packages to @scope_package.js in its optimizer cache.
    // Only single generated JS/CSS filenames, not raw packages or arbitrary files.
    /^\/node_modules\/\.vite\/deps\/@?[A-Za-z0-9_][A-Za-z0-9_.-]*\.(?:js|css)$/.test(path)
  );
}

function send(response: ServerResponse, code: number, body: unknown) {
  response.statusCode = code;
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Security-Policy', "default-src 'none'");
  response.end(JSON.stringify(body));
}

async function body(request: IncomingMessage) {
  const declared = request.headers['content-length'];
  if (
    request.headers['content-encoding'] ||
    request.headers['transfer-encoding'] ||
    typeof declared !== 'string' ||
    !/^\d+$/.test(declared) ||
    Number(declared) > 4096 ||
    request.headers['content-type']?.split(';')[0]?.trim() !== 'application/json'
  )
    throw new Error('Invalid request');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > 4096) throw new Error('Invalid request');
    chunks.push(bytes);
  }
  if (size !== Number(declared)) throw new Error('Invalid request');
  const data: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid request');
  return data as Record<string, unknown>;
}

function exactKeys(data: Record<string, unknown>, keys: string[]) {
  return Object.keys(data).length === keys.length && keys.every((key) => Object.hasOwn(data, key));
}

export function createPanelAuthBoundary(
  auth: PanelAuth,
  port = 8787,
  localAdminReady = () => false,
  approval?: PanelApproval,
) {
  const hosts = new Set(['127.0.0.1:' + port, 'localhost:' + port]);

  function admitted(request: IncomingMessage, originRequired = false) {
    const host = request.headers.host;
    const origin = request.headers.origin;
    const fetchSite = request.headers['sec-fetch-site'];
    return (
      typeof host === 'string' &&
      hosts.has(host) &&
      ['127.0.0.1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress ?? '') &&
      (!originRequired || typeof origin === 'string') &&
      (origin === undefined || origin === 'http://' + host) &&
      [undefined, 'none', 'same-origin'].includes(fetchSite)
    );
  }

  function adminOrigin(request: IncomingMessage) {
    // The gateways must discard inbound markers and add only their own marker.
    // The direct 127.0.0.1 browser origin cannot receive cookies: raw hosted
    // loopback applications use that hostname on other ports.
    const lan = request.headers['x-pockethost-lan-proxy'];
    const local = request.headers['x-pockethost-local-admin-proxy'];
    return (lan === '1' && local === undefined) || (local === '1' && lan === undefined);
  }

  function state(request: IncomingMessage, touch = false) {
    const current = auth.state();
    const localControl = request.headers['x-pockethost-lan-proxy'] === undefined;
    if (current === 'configured' && adminOrigin(request) && auth.developmentBinding())
      return {
        state: current,
        authenticated: false,
        localControl,
        loginRequired: false,
        accessAllowed: true,
      };
    const user =
      current === 'configured' && adminOrigin(request)
        ? auth.authenticate(readPanelSessionCookie(request.headers.cookie), touch)
        : null;
    return {
      state: current,
      authenticated: user !== null,
      localControl: request.headers['x-pockethost-lan-proxy'] === undefined,
      ...(user ? { username: user.username } : {}),
    };
  }

  async function handleAuth(request: IncomingMessage, response: ServerResponse, path: string) {
    if (!admitted(request, request.method !== 'GET')) {
      send(response, 403, { error: 'forbidden' });
      return;
    }
    if (path === API + '/status' && request.method === 'GET') {
      send(response, 200, state(request));
      return;
    }
    if (
      request.method !== 'POST' ||
      request.headers['x-pockethost-intent'] !== 'panel-auth' ||
      !adminOrigin(request)
    ) {
      send(response, 403, { error: 'forbidden' });
      return;
    }
    if (path === API + '/setup') {
      if (auth.state() !== 'unconfigured') {
        send(response, 409, { error: 'account-state-changed' });
        return;
      }
      try {
        const data = await body(request);
        if (
          !exactKeys(data, ['username', 'password']) ||
          typeof data.username !== 'string' ||
          !/^[A-Za-z0-9._-]{1,64}$/.test(data.username) ||
          !validPanelPassword(data.password)
        )
          throw new Error('Invalid account input');
        const token = await auth.initializeAndLogin(data.username, data.password);
        const user = token ? auth.authenticate(token, false) : null;
        if (!token || !user) {
          send(response, 409, { error: 'account-state-changed' });
          return;
        }
        response.setHeader('Set-Cookie', panelSessionCookies(token));
        send(response, 200, {
          state: 'configured',
          authenticated: true,
          localControl: request.headers['x-pockethost-lan-proxy'] === undefined,
          username: user.username,
        });
      } catch {
        send(response, 400, { error: 'account-operation-refused' });
      }
      return;
    }
    if (approval && (path === API + '/approval' || path === API + '/activate')) {
      try {
        const data = await body(request);
        const action = data.action;
        if (action !== 'recover') throw new Error('Invalid approval action');
        const binding = auth.approvalBinding(action);
        if (!binding) {
          send(response, 409, { error: 'account-state-changed' });
          return;
        }
        const code = panelApprovalCode(action, data.proof);
        if (path === API + '/approval' && exactKeys(data, ['action', 'proof'])) {
          send(response, 200, { code, approved: approval.ready(action, code, binding) });
          return;
        }
        if (
          path !== API + '/activate' ||
          !exactKeys(data, ['action', 'proof', 'username', 'password']) ||
          typeof data.username !== 'string' ||
          !/^[A-Za-z0-9._-]{1,64}$/.test(data.username) ||
          !validPanelPassword(data.password)
        )
          throw new Error('Invalid account input');
        if (!approval.consume(action, code, binding)) {
          send(response, 403, { error: 'host-approval-required' });
          return;
        }
        await auth.recoverLocal(data.username, data.password, binding);
        // Existing session primitives perform automatic sign-in; a throttled
        // login leaves a configured account, not an ambiguous setup retry.
        const result = await auth.login(data.username, data.password);
        const user = result.ok ? auth.authenticate(result.token, false) : null;
        response.setHeader(
          'Set-Cookie',
          panelSessionCookies(result.ok && user ? result.token : null),
        );
        send(response, 200, {
          state: 'configured',
          authenticated: user !== null,
          localControl: request.headers['x-pockethost-lan-proxy'] === undefined,
          ...(user ? { username: user.username } : {}),
        });
      } catch {
        send(response, 400, { error: 'account-operation-refused' });
      }
      return;
    }
    if (auth.state() !== 'configured') {
      send(response, 409, { error: 'local-account-setup-required' });
      return;
    }
    try {
      const data = await body(request);
      if (path === API + '/login' && exactKeys(data, ['username', 'password'])) {
        const result = await auth.login(data.username, data.password);
        if (!result.ok) {
          send(response, result.throttled ? 429 : 401, { error: 'sign-in-refused' });
          return;
        }
        const user = auth.authenticate(result.token, false);
        if (!user) {
          send(response, 401, { error: 'sign-in-refused' });
          return;
        }
        response.setHeader('Set-Cookie', panelSessionCookies(result.token));
        send(response, 200, {
          state: 'configured',
          authenticated: true,
          localControl: request.headers['x-pockethost-lan-proxy'] === undefined,
          username: user.username,
        });
        return;
      }
      const token = readPanelSessionCookie(request.headers.cookie);
      if (path === API + '/login-required') {
        if (
          !exactKeys(data, ['required']) ||
          typeof data.required !== 'boolean' ||
          !auth.setLoginRequired(token, data.required)
        ) {
          send(response, 403, { error: 'login-mode-change-refused' });
          return;
        }
        response.setHeader('Set-Cookie', panelSessionCookies(null));
        send(response, 200, state(request));
        return;
      }
      if (!auth.authenticate(token)) {
        send(response, 401, { error: 'sign-in-required' });
        return;
      }
      if (path === API + '/logout' && exactKeys(data, [])) {
        auth.logout(token);
      } else if (
        path === API + '/password' &&
        exactKeys(data, ['currentPassword', 'newPassword'])
      ) {
        if (!(await auth.changePassword(token, data.currentPassword, data.newPassword))) {
          send(response, 401, { error: 'password-change-refused' });
          return;
        }
      } else {
        send(response, 404, { error: 'not-found' });
        return;
      }
      response.setHeader('Set-Cookie', panelSessionCookies(null));
      send(response, 200, {
        state: 'configured',
        authenticated: false,
        localControl: request.headers['x-pockethost-lan-proxy'] === undefined,
      });
    } catch {
      send(response, 400, { error: 'request-refused' });
    }
  }

  /** Register before every management middleware. Development access is an
   * explicit configured-account choice; invalid state always fails closed. */
  async function middleware(request: IncomingMessage, response: ServerResponse, next: () => void) {
    const path = route(request.url);
    if (path === API || path?.startsWith(API + '/')) {
      await handleAuth(request, response, path);
      return;
    }
    if (auth.state() === 'unconfigured') {
      next();
      return;
    }
    if (!path) {
      send(response, 400, { error: 'invalid-path' });
      return;
    }
    if (anonymousShell(path, request.method)) {
      if (
        localAdminReady() &&
        !adminOrigin(request) &&
        admitted(request) &&
        request.method === 'GET' &&
        SHELL.has(path) &&
        request.headers.accept?.includes('text/html')
      ) {
        response.writeHead(302, {
          Location: 'http://127.0.0.2:' + port + request.url,
          'Cache-Control': 'no-store',
        });
        response.end();
        return;
      }
      next();
      return;
    }
    if (
      admitted(request, request.method !== 'GET' && request.method !== 'HEAD') &&
      adminOrigin(request) &&
      (auth.developmentBinding() ||
        auth.authenticate(readPanelSessionCookie(request.headers.cookie)))
    ) {
      OWNER_REQUESTS.add(request);
      next();
      return;
    }
    send(response, 401, { error: 'sign-in-required' });
  }

  /** Use the installed Vite proxy's pre-upstream bypass for ttyd upgrades.
   * Do not substitute an HTTP-only middleware for upgrade admission. */
  function terminalUpgradeAllowed(request: IncomingMessage) {
    const path = route(request.url);
    if (!path?.startsWith('/terminal/')) return false;
    if (auth.state() === 'unconfigured') return true;
    return (
      admitted(request, true) &&
      adminOrigin(request) &&
      (auth.developmentBinding() !== null ||
        auth.authenticate(readPanelSessionCookie(request.headers.cookie)) !== null)
    );
  }

  return { middleware, terminalUpgradeAllowed };
}
