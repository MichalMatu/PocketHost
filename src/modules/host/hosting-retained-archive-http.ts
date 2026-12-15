import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { inspectProvisionedNodeArchive } from './node-archive-preflight.ts';
import { restoreProvisionedNodeArchive } from './node-archive-restore.ts';
import { portFree, readUnitStatusAsync } from './node-runit-probes.ts';
import { inspectArchiveDeletion, deleteReviewedArchive, inspectActiveDraftDeletion, deleteReviewedActiveDraft } from './hosting-archive-deletion.ts';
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
  provisioned?: {
    inspect: (id: string) => unknown;
    restore: (id: string, approval: unknown) => Promise<unknown>;
  };
};

export function nodeArchiveContext(
  root: string,
  roots?: { serviceRoot: string; logRoot: string },
): Context & { nodeDataRoot: string } {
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

export function nodeArchiveAccess(
  root: string,
  roots: { serviceRoot: string; logRoot: string } | undefined,
  executionEnabled: boolean,
): Pick<Access, 'context' | 'provisioned'> {
  const context = nodeArchiveContext(root, roots);
  return {
    context,
    ...(executionEnabled ? {
      provisioned: {
        inspect: (id: string) => inspectProvisionedNodeArchive(context, id),
        restore: (id: string, approval: unknown) => restoreProvisionedNodeArchive({
          ...context, free: portFree, status: readUnitStatusAsync,
        }, id, approval),
      },
    } : {}),
  };
}

function adapter(access: Access, id: string) {
  const { context } = access;
  const entry = listRetainedProjectArchives(context.root, context.kind).find((item) => item.id === id);
  if (!entry || entry.state !== 'retained') throw new Error('Archive requires reconciliation');
  if (entry.layout === 'draft') return {
    inspect: () => inspectDraftArchive(context, id),
    restore: (approval: unknown) => restoreDraftArchive(context, id, approval),
  };
  if (entry.layout === 'provisioned' && access.provisioned) {
    const provisioned = access.provisioned;
    return {
      inspect: () => provisioned.inspect(id),
      restore: (approval: unknown) => provisioned.restore(id, approval),
    };
  }
  throw new Error('Archive restore not supported for this layout');
}

/** Existing HTTP adapters attest host/origin before invoking this boundary.
 * Select the exact retained layout; unknown or incomplete archives never
 * fall back to another adapter or become restore permission. */
export async function serveRetainedArchives(
  request: IncomingMessage,
  response: ServerResponse,
  authorized: boolean,
  access: Access,
): Promise<boolean> {
  const { context, serialize, readQuick } = access;
  const route = request.url ?? '';
  const match = new RegExp(
    '^/(' + context.kind + '-[a-f0-9]{32})/(archive-revision|restore-archive|deletion-review|delete-archive|project-deletion-review|delete-project)$',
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
      send(200, adapter(access, match[1]!).inspect());
    } else if (request.method === 'GET' && match?.[2] === 'deletion-review') {
      adapter(access, match[1]!); // Same retained-layout and runtime admission.
      send(200, inspectArchiveDeletion(context, match[1]!));
    } else if (request.method === 'GET' && match?.[2] === 'project-deletion-review') {
      send(200, inspectActiveDraftDeletion(context, match[1]!));
    } else if (
      (request.method === 'POST' && match?.[2] === 'restore-archive') ||
      (request.method === 'DELETE' && (match?.[2] === 'delete-archive' || match?.[2] === 'delete-project'))
    ) {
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
        if (match[2] === 'delete-project') return deleteReviewedActiveDraft(context, id, approval);
        const admitted = adapter(access, id);
        return match[2] === 'delete-archive'
          ? deleteReviewedArchive(context, id, approval)
          : admitted.restore(approval);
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
