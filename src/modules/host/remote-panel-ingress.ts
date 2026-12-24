import { constants } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAbsolute, join } from 'node:path';
import type { PanelAuth } from './panel-auth.ts';
import { createRemotePanelAccessHandlers } from './remote-panel-access.ts';
import { protectPanelFrame } from './panel-frame-policy.ts';

const mime = new Map([
  ['js', 'text/javascript; charset=utf-8'],
  ['css', 'text/css; charset=utf-8'],
  ['woff2', 'font/woff2'],
  ['png', 'image/png'],
  ['svg', 'image/svg+xml'],
]);
const assetName = /^[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8,}\.(js|css|woff2|png|svg)$/;
const maximumAssetBytes = 16 * 1024 * 1024;

type Options = Parameters<typeof createRemotePanelAccessHandlers>[1] & {
  builtAdminDirectory: string;
  handleScopedSites: (request: IncomingMessage, response: ServerResponse) => void | Promise<void>;
};

/** Default-off request boundary; caller supplies only the built admin directory and scoped site handler.
 * This module does not bind to a port or configure publication. */
export function createRemotePanelIngress(auth: PanelAuth, options?: Options) {
  const handlers = options ? createRemotePanelAccessHandlers(auth, options) : undefined;
  if (options && !isAbsolute(options.builtAdminDirectory))
    throw new Error('Built admin path must be absolute');
  return async (request: IncomingMessage, response: ServerResponse) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    const refuse = (status: number) => response.writeHead(status).end();
    if (!handlers || !options) {
      refuse(404);
      return;
    }
    const target = request.url ?? '';
    if (target.startsWith('/api/v1/')) {
      let allowed = false;
      try {
        await handlers.api(request, response, () => {
          allowed = true;
        });
        if (allowed) await options.handleScopedSites(request, response);
      } catch {
        if (response.headersSent) response.destroy();
        else refuse(503);
      }
      return;
    }
    const urls = target.split('?');
    const pathname = urls[0] ?? '';
    const name = pathname.startsWith('/assets/') ? pathname.slice(8) : '';
    const rootAsset = pathname === '/favicon.png' || pathname === '/favicon-dark.png';
    // Serve only the built document. The native browser router resolves page URLs and its 404.
    // This does not resolve files from the URL or pass requests to the LAN/Vite listener.
    const destination = request.headers['sec-fetch-dest'];
    const accept = request.headers.accept;
    const document =
      (destination === 'document' || destination === undefined) &&
      typeof accept === 'string' &&
      accept.split(',').some((value) => value.split(';')[0]?.trim() === 'text/html');
    const page = document && /^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]*$/.test(pathname);
    const asset = assetName.exec(name);
    if (
      (request.method !== 'GET' && request.method !== 'HEAD') ||
      (!page && !asset && !rootAsset)
    ) {
      refuse(404);
      return;
    }
    if (!(await handlers.verifyRequest(request))) {
      refuse(403);
      return;
    }
    try {
      const root = await realpath(options.builtAdminDirectory);
      const file = page
        ? join(root, 'index.html')
        : rootAsset
          ? join(root, pathname.slice(1))
          : join(root, 'assets', name);
      if ((await realpath(file)) !== file) {
        refuse(404);
        return;
      }
      const resource = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const info = await resource.stat();
        if (!info.isFile() || info.size === 0 || info.size > maximumAssetBytes) {
          refuse(404);
          return;
        }
        const data = await resource.readFile();
        if (
          page &&
          (!/src="\/assets\/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8,}\.js"/.test(data.toString('utf8')) ||
            /(?:@vite\/client|\/src\/main\.)/.test(data.toString('utf8')))
        ) {
          refuse(503);
          return;
        }
        const type = page
          ? 'text/html; charset=utf-8'
          : rootAsset
            ? 'image/png'
            : mime.get(asset?.[1] ?? '');
        if (!type) {
          refuse(404);
          return;
        }
        if (page) protectPanelFrame(response);
        response.setHeader('Content-Type', type);
        response.setHeader('Content-Length', data.length);
        response.writeHead(200).end(request.method === 'HEAD' ? undefined : data);
      } finally {
        await resource.close();
      }
    } catch {
      if (response.headersSent) response.destroy();
      else refuse(404);
    }
  };
}
