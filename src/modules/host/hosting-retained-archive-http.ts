import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import os from 'node:os';
import {
  inspectProvisionedNodeArchive,
  inspectStoppedProvisionedNode,
} from './node-archive-preflight.ts';
import { restoreProvisionedNodeArchive } from './node-archive-restore.ts';
import { portFree, readUnitStatusAsync } from './node-runit-probes.ts';
import {
  inspectArchiveDeletion,
  deleteReviewedArchive,
  inspectActiveDraftDeletion,
  deleteReviewedActiveDraft,
  inspectStoppedProjectDeletion,
  deleteStoppedProject,
} from './hosting-archive-deletion.ts';
import { inspectDraftArchive, restoreDraftArchive } from './hosting-draft-restore.ts';
import { listRetainedProjectArchives } from './hosting-retained-archives.ts';
import { requireRetirementUnpublished } from './hosting-retirement-publication.ts';
import { hasNamedPublication } from './named-publication-runtime.ts';
import { absent } from './node-runit-storage.ts';
import { NodeProjectHost } from './node-project-host.ts';
import type { RemovalApproval } from './node-project-retirement.ts';
import { activeReleasePrune, type AttestStopped } from './hosting-active-release-prune.ts';
import { backupNodeProject } from './node-project-backup.ts';
import { readNodeProjectJson } from './node-project-http-body.ts';
import type { QuickTunnelStatus } from './quick-tunnel-session.mjs';

type Context = Parameters<typeof restoreDraftArchive>[0];
type Access = {
  context: Context;
  backup?: (id: string, archived: boolean) => Promise<unknown>;
  serialize: <T>(job: () => Promise<T>) => Promise<T>;
  readQuick: ((id: string) => QuickTunnelStatus | Promise<QuickTunnelStatus>) | null;
  provisioned?: {
    inspect: (id: string) => unknown;
    restore: (id: string, approval: unknown) => Promise<unknown>;
    attestStopped?: AttestStopped;
    inspectStopped?: (id: string) => Promise<unknown>;
    deleteStopped?: (id: string, approval: unknown) => Promise<unknown>;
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
  retire?: (id: string, approval: RemovalApproval) => Promise<unknown>,
): Pick<Access, 'context' | 'provisioned' | 'backup'> {
  const context = nodeArchiveContext(root, roots);
  const stoppedOptions = { ...context, free: portFree, status: readUnitStatusAsync };
  return {
    context,
    backup: (id, archived) =>
      backupNodeProject({ context: stoppedOptions, id, archived, approved: true }),
    ...(executionEnabled
      ? {
          provisioned: {
            inspect: (id: string) => inspectProvisionedNodeArchive(context, id),
            attestStopped: (id: string) => inspectStoppedProvisionedNode(stoppedOptions, id),
            ...(retire
              ? {
                  inspectStopped: (id: string) => inspectStoppedProjectDeletion(stoppedOptions, id),
                  deleteStopped: (id: string, approval: unknown) =>
                    deleteStoppedProject(stoppedOptions, id, approval, (reviewed) => {
                      const project = new NodeProjectHost(root).inspect(id);
                      if (
                        project.name !== reviewed.name ||
                        project.candidateRelease !== reviewed.candidateRelease
                      )
                        throw new Error('Node project changed before retirement');
                      return retire(id, {
                        approved: true,
                        expectedRevision: project.deploymentCount,
                        expectedCandidate: reviewed.candidateRelease,
                        expectedActiveRelease: reviewed.activeRelease,
                      });
                    }),
                }
              : {}),
            restore: (id: string, approval: unknown) =>
              restoreProvisionedNodeArchive(
                {
                  ...context,
                  free: portFree,
                  status: readUnitStatusAsync,
                },
                id,
                approval,
              ),
          },
        }
      : {}),
  };
}

function adapter(access: Access, id: string) {
  const { context } = access;
  const entry = listRetainedProjectArchives(context.root, context.kind).find(
    (item) => item.id === id,
  );
  if (!entry || entry.state !== 'retained') throw new Error('Archive requires reconciliation');
  if (entry.layout === 'draft')
    return {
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

function activeDeletionAdapter(access: Access, id: string) {
  const { context } = access;
  const marker = path.join(context.root, id, '.pockethost-' + context.kind + '-runtime.json');
  if (absent(marker))
    return {
      inspect: () => inspectActiveDraftDeletion(context, id),
      remove: (approval: unknown) => deleteReviewedActiveDraft(context, id, approval),
    };
  const stopped = access.provisioned;
  if (!stopped?.inspectStopped || !stopped.deleteStopped)
    throw new Error('Stopped project deletion unavailable');
  return {
    inspect: () => stopped.inspectStopped!(id),
    remove: (approval: unknown) => stopped.deleteStopped!(id, approval),
  };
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
    '^/(' +
      context.kind +
      '-[a-f0-9]{32})/(archive-revision|restore-archive|deletion-review|delete-archive|project-deletion-review|delete-project)$',
  ).exec(route);
  const release = new RegExp(
    '^/(' + context.kind + '-[a-f0-9]{32})/releases/(r-[a-f0-9]{32})/prune$',
  ).exec(route);
  if (route !== '/archived' && !match && !release) return false;
  const send = (status: number, body: unknown) => {
    response.statusCode = status;
    response.end(JSON.stringify(body));
  };
  if (!authorized) {
    send(403, { error: 'owner-access-required' });
    return true;
  }
  try {
    if (release) {
      const id = release[1]!;
      const target = release[2]!;
      const attest = access.provisioned?.attestStopped;
      if (request.method === 'GET') {
        send(200, await serialize(() => activeReleasePrune(context, attest, id, target)));
      } else if (request.method === 'DELETE') {
        if (
          !request.headers.origin ||
          request.headers['x-pockethost-intent'] !== 'owned-' + context.kind + '-project'
        ) {
          send(403, { error: 'mutation-not-authorized' });
          return true;
        }
        if (request.headers['content-type']?.split(';')[0]?.trim() !== 'application/json')
          throw new RangeError('Release operation requires JSON approval');
        const approval = await readNodeProjectJson(request, 1024);
        if (
          !approval ||
          typeof approval !== 'object' ||
          Array.isArray(approval) ||
          Object.keys(approval).sort().join(',') !== 'approved,expectedRevision' ||
          !('approved' in approval) ||
          approval.approved !== true ||
          !('expectedRevision' in approval) ||
          typeof approval.expectedRevision !== 'string' ||
          !/^[a-f0-9]{64}$/.test(approval.expectedRevision)
        )
          throw new RangeError('Invalid release deletion approval');
        const expected = approval.expectedRevision;
        send(
          200,
          await serialize(async () => {
            await requireRetirementUnpublished(id, hasNamedPublication, readQuick);
            return activeReleasePrune(context, attest, id, target, expected);
          }),
        );
      } else send(404, { error: 'not-found' });
    } else if (request.method === 'GET' && route === '/archived') {
      send(200, { archives: listRetainedProjectArchives(context.root, context.kind) });
    } else if (request.method === 'GET' && match?.[2] === 'archive-revision') {
      send(200, adapter(access, match[1]!).inspect());
    } else if (request.method === 'GET' && match?.[2] === 'deletion-review') {
      adapter(access, match[1]!); // Same retained-layout and runtime admission.
      send(200, inspectArchiveDeletion(context, match[1]!));
    } else if (request.method === 'GET' && match?.[2] === 'project-deletion-review') {
      send(200, await activeDeletionAdapter(access, match[1]!).inspect());
    } else if (
      (request.method === 'POST' && match?.[2] === 'restore-archive') ||
      (request.method === 'DELETE' &&
        (match?.[2] === 'delete-archive' || match?.[2] === 'delete-project'))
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
        if (match[2] === 'delete-project')
          return activeDeletionAdapter(access, id).remove(approval);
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
