import type { IncomingMessage, ServerResponse } from 'node:http';
import { hasRemotePanelOwnerSession } from './panel-auth-http.ts';

export type PanelOwnerHandler = (
  request: IncomingMessage,
  response: ServerResponse,
) => void | Promise<void>;

/** Invoke one canonical mounted API in process, never the LAN gateway or Vite. */
export function bindVerifiedPanelOwnerMount(
  path: string,
  handler: PanelOwnerHandler,
): PanelOwnerHandler {
  if (!/^\/api\/v1(?:\/[a-z][a-z0-9-]*)+$/.test(path)) {
    throw new Error('Invalid canonical panel API mount');
  }
  return async (request, response) => {
    const target = request.url ?? '';
    const pathname = target.split('?')[0];
    if (
      !hasRemotePanelOwnerSession(request) ||
      (pathname !== path && !pathname?.startsWith(path + '/'))
    ) {
      response.setHeader('Cache-Control', 'no-store');
      response.writeHead(404).end();
      return;
    }
    const remainder = target.slice(path.length);
    request.url = remainder.startsWith('/') ? remainder : '/' + remainder;
    try {
      await handler(request, response);
    } finally {
      request.url = target;
    }
  };
}

export class PanelLocalOnlyOperation extends Error {}

export function requireLocalPanelOperation(protectedEntry: boolean) {
  if (protectedEntry) throw new PanelLocalOnlyOperation('Operation requires the local panel');
}
