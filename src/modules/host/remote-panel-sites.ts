import type { IncomingMessage, ServerResponse } from 'node:http';
import type { createMutationQueue } from './mutation-queue.ts';
import { hasRemotePanelOwnerSession } from './panel-auth-http.ts';
import { RetirementPublicationConflict } from './hosting-retirement-publication.ts';
import type { SiteFleetHost } from './site-fleet-host.ts';
import { readStaticCreationName } from './static-creation-http.ts';

type Sites = Pick<SiteFleetHost, 'list' | 'inspect' | 'start' | 'stop'> & Partial<Pick<SiteFleetHost, 'create'>>;
type Serialize = ReturnType<typeof createMutationQueue>;
const siteRoute = /^\/api\/v1\/sites\/(site-[a-f0-9]{32})(?:\/(start|stop))?$/;

/** Use the same fleet and mutation queue as LAN Static management; never proxy the LAN gateway. */
export function createRemotePanelSitesHandler(fleet: Sites, serialize: Serialize, requireUnpublished: (id: string) => Promise<void>) {
  return async (request: IncomingMessage, response: ServerResponse) => {
    const send = (status: number, body: unknown) => {
      response.setHeader('Cache-Control', 'no-store');
      response.setHeader('Content-Type', 'application/json; charset=utf-8');
      response.writeHead(status).end(request.method === 'HEAD' ? undefined : JSON.stringify(body));
    };
    if (!hasRemotePanelOwnerSession(request)) { send(401, { error: 'sign-in-required' }); return; }
    const route = request.url ?? '';
    const match = siteRoute.exec(route);
    const id = match?.[1];
    const action = match?.[2];
    try {
      if (request.method === 'GET' || request.method === 'HEAD') {
        if (route === '/api/v1/sites') { send(200, { sites: fleet.list() }); return; }
        if (id && !action) { send(200, { site: fleet.inspect(id) }); return; }
      }
      if (request.method === 'POST' && route === '/api/v1/sites/' && fleet.create) {
        if (request.headers['x-pockethost-intent'] !== 'owned-sites' ||
            request.headers['content-type']?.split(';')[0]?.trim() !== 'application/json') {
          send(403, { error: 'site-action-refused' });
          return;
        }
        let name: string;
        try { name = await readStaticCreationName(request); }
        catch (error) {
          if (!(error instanceof RangeError || error instanceof SyntaxError)) throw error;
          send(400, { error: 'invalid-static-site-input' });
          return;
        }
        try {
          const site = await serialize(() => fleet.create!(name));
          send(201, { site });
        } catch (error) {
          if (!(error instanceof RangeError || error instanceof SyntaxError)) throw error;
          send(400, { error: 'invalid-static-site-input' });
        }
        return;
      }
      if (request.method === 'POST' && id && (action === 'start' || action === 'stop')) {
        if (request.headers['x-pockethost-intent'] !== 'owned-sites' ||
            request.headers['transfer-encoding'] !== undefined ||
            ![undefined, '0'].includes(request.headers['content-length'])) {
          send(403, { error: 'site-action-refused' });
          return;
        }
        request.resume();
        const site = await serialize(async () => {
          if (action === 'start') return fleet.start(id);
          await requireUnpublished(id);
          return fleet.stop(id);
        });
        send(200, { site });
        return;
      }
      send(404, { error: 'not-found' });
    } catch (error) {
      send(409, { error: error instanceof RetirementPublicationConflict ? 'active-publication' : 'owned-site-operation-rejected' });
    }
  };
}
