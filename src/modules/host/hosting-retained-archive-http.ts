import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { inspectDraftArchive, restoreDraftArchive } from './hosting-draft-restore.ts';
import { listRetainedProjectArchives } from './hosting-retained-archives.ts';
import { requireRetirementUnpublished } from './hosting-retirement-publication.ts';
import { hasNamedPublication } from './named-publication-runtime.ts';
import { readNodeProjectJson } from './node-project-http-body.ts';
import type { QuickTunnelStatus } from './quick-tunnel-session.mjs';

type Context = Parameters<typeof restoreDraftArchive>[0];
type Access = {
  context: Context;
  serialize: <T>(job: () => Promise<T>) => Promise<T>;
  readQuick: ((id: string) => QuickTunnelStatus | Promise<QuickTunnelStatus>) | null;
};

export function nodeArchiveContext(
  root: string,
  roots?: { serviceRoot: string; logRoot: string },
): Context {
  const state = path.join(os.homedir(), '.local/state/pockethost');
  return {
    kind: 'node',
    root,
    serviceRoot: roots?.serviceRoot ?? '/data/data/com.termux/files/usr/var/service',
    logRoot: roots?.logRoot ?? '/data/data/com.termux/files/usr/var/log/sv',
    registerFile: path.join(state, 'h3-runit-registry.json'),
    nodeDataRoot: path.join(state, 'node-project-data'),
    pythonContainer: '',
  };
}

/** Existing HTTP adapters attest host/origin before invoking this boundary.
 * Only archive metadata and verified draft restore are exposed. A retained
 * provisioned or incomplete entry is not permission to restore or delete. */
export async function serveRetainedArchives(
  request: IncomingMessage,
  response: ServerResponse,
  authorized: boolean,
  access: Access,
): Promise<boolean> {
  const { context, serialize, readQuick } = access;
  const route = request.url ?? '';
  const match = new RegExp(
    '^/(' + context.kind + '-[a-f0-9]{32})/(archive-revision|restore-archive)$',
  ).exec(route);
  if (route !== '/archived' && !match) return false;
  const send = (status: number, body: unknown) => {
    response.statusCode = status;
    response.end(JSON.stringify(body));
  };
  if (!authorized) {
    send(403, { error: 'owner-access-required' });
    return true;
  }
  try {
    if (request.method === 'GET' && route === '/archived') {
      send(200, { archives: listRetainedProjectArchives(context.root, context.kind) });
    } else if (request.method === 'GET' && match?.[2] === 'archive-revision') {
      send(200, inspectDraftArchive(context, match[1]!));
    } else if (request.method === 'POST' && match?.[2] === 'restore-archive') {
      if (
        !request.headers.origin ||
        request.headers['x-pockethost-intent'] !== 'owned-' + context.kind + '-project'
      ) {
        send(403, { error: 'mutation-not-authorized' });
        return true;
      }
      if (request.headers['content-type']?.split(';')[0]?.trim() !== 'application/json')
        throw new RangeError('Archive operation requires JSON approval');
      const approval = await readNodeProjectJson(request, 1024);
      const id = match[1]!;
      const result = await serialize(async () => {
        await requireRetirementUnpublished(id, hasNamedPublication, readQuick);
        return restoreDraftArchive(context, id, approval);
      });
      send(200, result);
    } else send(404, { error: 'not-found' });
  } catch (error) {
    const invalid = error instanceof RangeError || error instanceof SyntaxError;
    send(invalid ? 400 : 409, {
      error: invalid ? 'invalid-archive-input' : 'archive-operation-refused',
    });
  }
  return true;
}
