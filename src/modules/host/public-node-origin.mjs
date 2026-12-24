import http from 'node:http';
import { observeTrafficResponse } from './traffic-http.mjs';
import { withoutPanelSessionCookie, withoutPanelSetCookie } from './panel-auth-cookies.ts';

const ID = /^node-[a-f0-9]{32}$/;
const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
const HOP_HEADERS = [
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
];

function applicationPath(raw) {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//')) return null;
  try {
    const pathname = decodeURIComponent(raw.split('?')[0]);
    if (
      pathname.includes('\\') ||
      pathname.includes('%') ||
      pathname.includes('#') ||
      pathname.includes('?') ||
      pathname.includes('//') ||
      Array.from(pathname).some((char) => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127) ||
      pathname.split('/').some((part) => part === '.' || part === '..') ||
      pathname.toLowerCase().startsWith('/__pockethost')
    )
      return null;
    return raw;
  } catch {
    return null;
  }
}

function applicationHeaders(headers) {
  const named = String(headers.connection ?? '')
    .toLowerCase()
    .split(',')
    .map((name) => name.trim());
  const forwarded = Object.fromEntries(
    Object.entries(headers).filter(
      ([name]) =>
        !HOP_HEADERS.includes(name) &&
        !named.includes(name) &&
        !name.startsWith('x-pockethost-') &&
        !name.startsWith('x-forwarded-') &&
        name !== 'forwarded' &&
        name !== 'host',
    ),
  );
  const cookie = withoutPanelSessionCookie(forwarded.cookie);
  if (cookie) forwarded.cookie = cookie;
  else delete forwarded.cookie;
  const setCookie = withoutPanelSetCookie(forwarded['set-cookie']);
  if (setCookie) forwarded['set-cookie'] = setCookie;
  else delete forwarded['set-cookie'];
  return forwarded;
}

function reject(response, status) {
  if (response.headersSent) {
    response.destroy();
    return;
  }
  response.setHeader('Cache-Control', 'no-store');
  if (status === 405) response.setHeader('Allow', METHODS.join(', '));
  response.writeHead(status);
  response.end();
}

/** Shared application HTTP transport; wrappers retain distinct identity admission.
 * @param {{resolveTarget: () => any, allowRequest?: (request: http.IncomingMessage) => number, publicHostname?: string}} options
 * @param {RegExp} identity
 * @param {((target: any) => ((observation: any) => boolean) | undefined) | null} [resolveRecorder]
 */
function createApplicationOrigin(
  { resolveTarget, allowRequest = () => 200, publicHostname },
  identity,
  resolveRecorder = null,
) {
  const server = http.createServer(async (request, response) => {
    const allowed = allowRequest(request);
    if (allowed !== 200) return reject(response, allowed);
    if (!METHODS.includes(request.method)) return reject(response, 405);
    const route = applicationPath(request.url);
    if (route === null) return reject(response, 404);
    let target;
    try {
      target = await resolveTarget();
    } catch {
      return reject(response, 503);
    }
    if (request.aborted || response.destroyed) return;
    if (
      !target ||
      !identity.test(target.projectId) ||
      !Number.isSafeInteger(target.port) ||
      target.port < 1024 ||
      target.port > 65535
    )
      return reject(response, 503);

    // Optional Python LAN instrumentation cannot affect application responses.
    try {
      const record = resolveRecorder?.(target);
      if (record) observeTrafficResponse(request, response, record);
    } catch {
      // Analytics failure is not an application failure.
    }
    const upstream = http.request(
      {
        host: '127.0.0.1',
        port: target.port,
        path: route,
        method: request.method,
        headers: {
          ...applicationHeaders(request.headers),
          ...(publicHostname
            ? {
                host: publicHostname,
                'x-forwarded-host': publicHostname,
                'x-forwarded-proto': 'https',
                'x-forwarded-port': '443',
              }
            : { host: '127.0.0.1:' + target.port }),
        },
        agent: false,
        timeout: 10000,
      },
      (incoming) => {
        response.writeHead(incoming.statusCode ?? 502, applicationHeaders(incoming.headers));
        incoming.on('error', () => response.destroy());
        incoming.pipe(response);
      },
    );
    upstream.on('timeout', () => upstream.destroy());
    upstream.on('error', () => reject(response, 502));
    request.on('error', () => upstream.destroy());
    response.on('close', () => upstream.destroy());
    request.pipe(upstream);
  });
  server.on('upgrade', (_request, socket) => socket.destroy());
  server.on('connect', (_request, socket) => socket.destroy());
  server.maxConnections = 64;
  server.requestTimeout = 30000;
  server.headersTimeout = 5000;
  server.keepAliveTimeout = 2000;
  return server;
}

export function createNodeApplicationOrigin(options) {
  return createApplicationOrigin(options, ID);
}

/** Python uses the same owned application HTTP transport for LAN and public origins. */
export function createPythonApplicationOrigin(options) {
  return createApplicationOrigin(options, /^python-[a-f0-9]{32}$/, options.resolveRecorder);
}

/** One loopback-only public origin for one exact, repeatedly attested project. */
async function startPublicApplicationOrigin(projectId, resolveOwned, identity, createOrigin) {
  if (!identity.test(projectId) || typeof resolveOwned !== 'function')
    throw new RangeError('Invalid public application origin');
  const server = createOrigin({
    resolveTarget: async () => {
      const target = await resolveOwned(projectId);
      return target?.projectId === projectId ? target : null;
    },
  });
  await new Promise((resolve, rejectStart) => {
    server.once('error', rejectStart);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', rejectStart);
      resolve();
    });
  });
  return server;
}

export function startPublicNodeOrigin({ projectId, resolveOwnedNode }) {
  return startPublicApplicationOrigin(projectId, resolveOwnedNode, ID, createNodeApplicationOrigin);
}

export function startPublicPythonOrigin({ projectId, resolveOwnedPython }) {
  return startPublicApplicationOrigin(
    projectId,
    resolveOwnedPython,
    /^python-[a-f0-9]{32}$/,
    createPythonApplicationOrigin,
  );
}
