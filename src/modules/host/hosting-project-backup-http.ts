import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { readNodeProjectJson } from './node-project-http-body.ts';
import { ResticWorkspaceAdmin } from './termux-restic-admin.ts';
import { ResticInventoryPressure } from './restic-snapshot-inventory.ts';
import {
  projectBackupIncomplete,
  projectBackupState,
  readProjectRestoreReceipt,
  restoreProjectBackup,
} from './hosting-project-backup.ts';
import type { Exec } from './termux-admin.ts';

type Access = {
  kind: 'site' | 'node' | 'python';
  authorized: boolean;
  enabled: boolean;
  intent: string;
  serialize: <T>(job: () => Promise<T>) => Promise<T>;
  capture: (id: string, archived: boolean) => Promise<unknown>;
  state?: string;
  run?: Exec;
};

/** Existing runtime HTTP adapters own host/origin admission and mutation queues.
 * A snapshot is independent of the live catalog; staging never activates a project. */
export async function serveProjectBackups(
  request: IncomingMessage,
  response: ServerResponse,
  access: Access,
): Promise<boolean> {
  const { kind, authorized, enabled, intent, serialize, capture, run } = access;
  const state = access.state ?? projectBackupState();
  const route = request.url ?? '';
  const match = new RegExp(
    '^/(' + kind + '-[a-f0-9]{32})/project-backups(?:/([a-f0-9]{64})/stage)?$',
  ).exec(route);
  if (!match && route !== '/project-backups') return false;
  const send = (status: number, body: unknown) => {
    response.statusCode = status;
    response.end(JSON.stringify(body));
  };
  if (!authorized) {
    send(403, { error: 'owner-access-required' });
    return true;
  }
  try {
    if (request.method === 'GET' && match?.[2]) {
      send(200, readProjectRestoreReceipt(state, match[1]!, match[2]));
    } else if (request.method === 'GET') {
      const scoped = await ResticWorkspaceAdmin.projectInventory(kind, state, run, match?.[1]);
      send(200, {
        snapshots: scoped.map(({ backupAttempt, ...item }) =>
          projectBackupIncomplete(state, item.projectId, item.snapshot, backupAttempt)
            ? { ...item, quality: 'incomplete' }
            : item,
        ),
        enabled,
      });
    } else if (request.method === 'POST' && match) {
      if (
        !enabled ||
        !request.headers.origin ||
        request.headers['x-pockethost-intent'] !== intent
      ) {
        send(403, { error: 'mutation-not-authorized' });
        return true;
      }
      if (request.headers['content-type']?.split(';')[0]?.trim() !== 'application/json')
        throw new RangeError('Expected JSON approval');
      const value = await readNodeProjectJson(request, 1024);
      if (!value || typeof value !== 'object' || Array.isArray(value))
        throw new RangeError('Invalid project backup approval');
      const body = value as Record<string, unknown>;
      const id = match[1]!;
      const snapshot = match[2];
      if (snapshot) {
        if (Object.keys(body).join(',') !== 'approved' || body.approved !== true)
          throw new RangeError('Expected staging approval');
        const result = await serialize(() =>
          restoreProjectBackup({ id, snapshot, state, approved: true, ...(run ? { run } : {}) }),
        );
        send(200, {
          projectId: id,
          snapshot,
          stagingId: path.basename(result.restoredTo),
          verified: true,
          restoredLive: false,
        });
      } else {
        if (
          Object.keys(body).sort().join(',') !== 'approved,archived' ||
          body.approved !== true ||
          typeof body.archived !== 'boolean'
        )
          throw new RangeError('Expected project backup approval');
        const archived = body.archived;
        send(201, await serialize(() => capture(id, archived)));
      }
    } else send(404, { error: 'not-found' });
  } catch (error) {
    if (
      request.method === 'GET' &&
      route === '/project-backups' &&
      error instanceof ResticInventoryPressure
    ) {
      send(409, { error: 'project-backup-inventory-pressure' });
      return true;
    }
    const invalid = error instanceof RangeError || error instanceof SyntaxError;
    send(invalid ? 400 : 409, {
      error: invalid ? 'invalid-project-backup-input' : 'project-backup-operation-refused',
    });
  }
  return true;
}
