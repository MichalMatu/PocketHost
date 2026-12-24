import type { IncomingMessage, ServerResponse } from 'node:http';
import { namedEnabled, namedPublicationHost } from './named-publication-runtime.ts';
import { projectIdentity, type NamedKind } from './named-publication-store.ts';

type Options = {
  kind: NamedKind;
  authorized: boolean;
  enabled: boolean;
  intent: string;
  serialize: <T>(job: () => Promise<T>) => Promise<T>;
};

const errors = new Set([
  'cloudflare-permission-denied',
  'cloudflare-hostname-conflict',
  'active-quick-publication',
  'named-publication-conflict',
  'named-publication-reconciliation-required',
  'cloudflare-account-unavailable',
  'named-application-unavailable',
  'named-account-changed',
  'cloudflare-zone-mismatch',
  'invalid-publication-subdomain',
  'named-connector-not-running',
]);

async function body(request: IncomingMessage): Promise<Record<string, unknown>> {
  if (
    request.headers['content-type']?.split(';')[0]?.trim() !== 'application/json' ||
    request.headers['content-encoding']
  )
    throw Error('invalid-input');
  let length = 0;
  const chunks: Buffer[] = [];
  request.setTimeout(10000, () => request.destroy());
  try {
    for await (const chunk of request) {
      const bytes = Buffer.from(chunk);
      length += bytes.length;
      if (length > 2048) throw Error('invalid-input');
      chunks.push(bytes);
    }
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('invalid-input');
    return value;
  } finally {
    request.setTimeout(0);
  }
}

/** Called only after each existing runtime's local host/origin boundary.
 * Reuses its owner authorization and mutation queue, no new authority. */
export async function serveNamedPublications(
  request: IncomingMessage,
  response: ServerResponse,
  options: Options,
  createHost: typeof namedPublicationHost = namedPublicationHost,
): Promise<boolean> {
  const route = request.url;
  if (route !== '/named-publications' && route !== '/named-zones') return false;
  const send = (status: number, value: unknown) => {
    response.statusCode = status;
    response.end(JSON.stringify(value));
  };
  if (!options.authorized) {
    send(403, { error: 'owner-access-required' });
    return true;
  }
  try {
    const host = createHost();
    const enabled = options.enabled && namedEnabled(options.kind);
    if (request.method === 'GET') {
      if (route === '/named-zones') {
        send(200, { zones: enabled ? await host.zones() : [] });
      } else {
        send(200, {
          publications: await host.statuses(options.kind),
          enabled,
          tunnel: host.tunnelStatus(),
        });
      }
      return true;
    }
    if (
      route !== '/named-publications' ||
      request.method !== 'POST' ||
      !request.headers.origin ||
      request.headers['x-pockethost-intent'] !== options.intent
    ) {
      send(403, { error: 'publication-not-authorized' });
      return true;
    }
    const input = await body(request);
    if (!projectIdentity(options.kind, input.siteId) || input.approved !== true)
      throw Error('invalid-input');
    const siteId = input.siteId;
    await options.serialize(async () => {
      if (
        input.action === 'publish' &&
        enabled &&
        Object.keys(input).sort().join(',') === 'action,approved,siteId,subdomain,zoneId' &&
        typeof input.zoneId === 'string' &&
        /^[a-f0-9]{32}$/.test(input.zoneId) &&
        typeof input.subdomain === 'string' &&
        input.subdomain.length <= 63
      ) {
        await host.publish(options.kind, siteId, input.zoneId, input.subdomain);
      } else if (
        input.action === 'unpublish' &&
        Object.keys(input).sort().join(',') === 'action,approved,siteId'
      ) {
        await host.unpublish(options.kind, siteId);
      } else throw Error('invalid-input');
    });
    send(200, {
      publications: await host.statuses(options.kind),
      enabled,
      tunnel: host.tunnelStatus(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    send(message === 'invalid-input' ? 400 : 409, {
      error: errors.has(message) ? message : 'named-publication-unconfirmed',
    });
  }
  return true;
}
