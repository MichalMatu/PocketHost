import http from 'node:http';
import { readFileSync, lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createTrafficRecorder } from './traffic-store.mjs';
import { observeTrafficResponse } from './traffic-http.mjs';

const MIME = Object.freeze({
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  md: 'text/plain; charset=utf-8',
  yaml: 'text/plain; charset=utf-8',
  yml: 'text/plain; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  wasm: 'application/wasm',
});
const RELEASE = /^r-[a-f0-9]{32}$/;
const ID = /^site-[a-f0-9]{32}$/;

function checkDirectory(folder) {
  const s = lstatSync(folder);
  if (!s.isDirectory() || s.isSymbolicLink() || realpathSync(folder) !== folder)
    throw new Error('Unsafe owned static directory');
}
function getFile(root, uri) {
  if (
    typeof uri !== 'string' ||
    !uri.startsWith('/') ||
    uri.startsWith('//') ||
    /%(?:2f|5c|00)/i.test(uri)
  )
    throw new Error('Unsafe URL');
  const raw = uri.split('?')[0];
  const decoded = decodeURIComponent(raw);
  if (decoded.includes('\0') || decoded.includes('\\')) throw new Error('Unsafe URL');
  // Static generators use nested directory index URLs. Preserve strict
  // segment and ownership checks, mapping only explicit trailing-slash paths.
  const segments = decoded === '/'
    ? ['index.html']
    : decoded.endsWith('/')
      ? [...decoded.slice(1, -1).split('/'), 'index.html']
      : decoded.slice(1).split('/');
  if (
    segments.length > 6 ||
    segments.some(
      (part) =>
        !part ||
        part === '..' ||
        part === '.' ||
        part.startsWith('.') ||
        !/^[\p{L}\p{N}_ ()@+-][\p{L}\p{N}_. ()@+-]*$/u.test(part),
    )
  )
    throw new Error('Unsafe asset request');
  let dir = root;
  for (const part of segments.slice(0, -1)) {
    dir = path.join(dir, part);
    checkDirectory(dir);
  }
  const filename = path.join(dir, segments.at(-1));
  const stat = lstatSync(filename);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 2 * 1024 * 1024)
    throw new Error('Static file refused');
  const base = segments.at(-1);
  const ext = base.split('.').at(-1).toLowerCase();
  const textTemplate = /\.(?:ya?ml\.dist|css\.sample)$/i.test(base) || base === 'VERSION';
  if (!textTemplate && !Object.hasOwn(MIME, ext)) throw new Error('Unsupported asset');
  return { bytes: readFileSync(filename), type: textTemplate ? MIME.txt : MIME[ext] };
}
function getRelease(site, id, port, instance, selectedRelease = null) {
  checkDirectory(site);
  const markerFile = path.join(site, '.pockethost-site.json');
  const stat = lstatSync(markerFile);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 8192)
    throw new Error('Unsafe site marker');
  const marker = JSON.parse(readFileSync(markerFile, 'utf8'));
  if (
    marker.schema !== 1 ||
    marker.owner !== 'pockethost-h2' ||
    marker.id !== id ||
    marker.port !== port ||
    marker.instance !== instance ||
    !RELEASE.test(marker.activeRelease)
  )
    throw new Error('Invalid site ownership');
  const releases = path.join(site, 'releases');
  checkDirectory(releases);
  if (selectedRelease !== null && !RELEASE.test(selectedRelease))
    throw new Error('Invalid archived release selection');
  const release = selectedRelease ?? marker.activeRelease;
  const root = path.join(releases, release);
  checkDirectory(root);
  return { root, release };
}

/** Inert when imported; an explicitly owned child process starts the server. */
export function startSiteServer({ port, id, instance, site = process.cwd(), trafficRoot = null }) {
  if (
    !Number.isSafeInteger(port) ||
    port < 1024 ||
    port > 65535 ||
    !ID.test(id) ||
    !/^[0-9a-f-]{36}$/.test(instance)
  )
    throw new Error('Invalid owned site server configuration');
  getRelease(site, id, port, instance);
  let recorder = null;
  try {
    if (trafficRoot) recorder = createTrafficRecorder(trafficRoot, id);
  } catch {
    // Telemetry is optional; serving the verified release is not.
  }
  const server = http.createServer((request, response) => {
    if (recorder) {
      try {
        observeTrafficResponse(request, response, recorder.record);
      } catch {
        // A collector failure must not interrupt an owned site.
      }
    }
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    response.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; " +
        "script-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'none'; " +
        "object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    );
    response.setHeader('X-PocketHost-Instance', instance);
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405, { Allow: 'GET, HEAD' });
      response.end();
      return;
    }
    try {
      // An archived preview never switches the active marker. The release
      // identifier is allowlisted, and assets are read from that exact tree.
      let assetPath = request.url;
      let selectedRelease = null;
      if (request.url?.startsWith('/__versions/')) {
        const match = /^\/__versions\/(r-[a-f0-9]{32})(\/[^?#]*)?(?:\?[^#]*)?$/.exec(request.url);
        if (!match) throw new Error('Invalid archived preview');
        selectedRelease = match[1];
        assetPath = match[2] || '/';
      }
      const served = getRelease(site, id, port, instance, selectedRelease);
      const { bytes, type } = getFile(served.root, assetPath);
      // Release identity comes from the same verified marker used to read
      // the asset, not from a second, potentially different disk read.
      response.setHeader('X-PocketHost-Release', served.release);
      response.writeHead(200, { 'Content-Type': type, 'Content-Length': bytes.length });
      response.end(request.method === 'HEAD' ? undefined : bytes);
    } catch {
      response.writeHead(404);
      response.end();
    }
  });
  server.on('error', () => {
    process.exitCode = 3;
  });
  server.listen(port, '127.0.0.1', () => console.log('PocketHost owned H2 site listening'));
  process.once('SIGTERM', () =>
    server.close(async () => {
      try {
        await recorder?.close();
      } finally {
        process.exit(0);
      }
    }),
  );
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  try {
    startSiteServer({
      port: Number(process.argv[2]),
      instance: process.argv[3],
      id: process.argv[4],
      trafficRoot:
        process.cwd() ===
        path.join(os.homedir(), 'Projects', 'PocketHost-UserSites', process.argv[4] ?? '')
          ? path.join(os.homedir(), '.local', 'state', 'pockethost', 'traffic-v1')
          : null,
    });
  } catch {
    process.exitCode = 2;
  }
}
