import { serveRetainedArchives } from './hosting-retained-archive-http.ts';
import { serveProjectBackups } from './hosting-project-backup-http.ts';
import { namedSnapshot } from './named-publication-runtime.ts';
import { serveNamedPublications } from './named-publication-http.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { nodeOwnerAccess } from './node-owner-access.ts';
import { serveRecoverySettings } from './hosting-recovery-http.ts';
import { PythonProjectHost } from './python-project-host.ts';
import { PythonProjectRuntime } from './python-project-runtime.ts';
import { PythonProjectWorkflow } from './python-project-workflow.ts';
import { registerPanelHostingRecovery } from './hosting-recovery-sweep.ts';
import { DetachedQuickTunnelRegistry } from './quick-tunnel-session.mjs';

const hosts = new Set(['127.0.0.1:8787', 'localhost:8787']);
const origins = new Set(['http://127.0.0.1:8787', 'http://localhost:8787']);
const release = /^r-[a-f0-9]{32}$/;
const sourceKeys = ['repository', 'commit', 'directory'];
const snapshotId = /^snapshot-[a-f0-9]{32}$/;

function object(value: unknown, keys: string[]): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).sort().join(',') !== [...keys].sort().join(',')
  )
    throw new RangeError('Invalid Python request fields');
  return value as Record<string, unknown>;
}

function text(value: unknown, pattern: RegExp): string {
  if (typeof value !== 'string' || !pattern.test(value))
    throw new RangeError('Invalid Python request selection');
  return value;
}

function source(body: Record<string, unknown>) {
  return {
    repository: text(body.repository, /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/),
    commit: text(body.commit, /^[a-f0-9]{40}$/),
    directory: text(body.directory, /^[A-Za-z0-9._/-]{0,512}$/),
  };
}

function approved(value: unknown): true {
  if (value !== true) throw new RangeError('Expected reviewed operation');
  return true;
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const max = 128 * 1024;
  const length = request.headers['content-length'];
  if (
    request.headers['content-encoding'] ||
    request.headers['content-type']?.split(';')[0]?.trim() !== 'application/json' ||
    (length && (!/^\d+$/.test(length) || Number(length) > max))
  )
    throw new RangeError('Invalid Python JSON body');
  request.setTimeout(20000, () => request.destroy());
  try {
    let size = 0;
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += bytes.length;
      if (size > max) throw new RangeError('Python request too large');
      chunks.push(bytes);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } finally {
    request.setTimeout(0);
  }
}

function configuredWorkflow(): PythonProjectWorkflow | null {
  const container = process.env.POCKETHOST_PYTHON_CONTAINER;
  if (process.env.POCKETHOST_ENABLE_OWNED_SITE_DEV !== '1' || !container) return null;
  const workflow = new PythonProjectWorkflow(
    new PythonProjectHost(),
    new PythonProjectRuntime({ container }),
    container,
    undefined,
    new DetachedQuickTunnelRegistry({ kind: 'python', container }),
  );
  const token = process.env.POCKETHOST_NODE_OWNER_TOKEN ?? '';
  if (nodeOwnerAccess(process.env.POCKETHOST_NODE_ACCESS_MODE, token).authorized(token))
    registerPanelHostingRecovery('python', {
      ids: () => workflow.recoveryIds(),
      recover: (id) => workflow.recover(id),
    });
  return workflow;
}

/** HTTP boundary for the existing Python workflow. No direct process commands,
 * source bytes, credentials or application environment in responses.
 */
export function createPythonProjectHttpApi(
  workflow: PythonProjectWorkflow | null = configuredWorkflow(),
  access = nodeOwnerAccess(
    process.env.POCKETHOST_NODE_ACCESS_MODE,
    process.env.POCKETHOST_NODE_OWNER_TOKEN ?? '',
  ),
  readNamed: typeof namedSnapshot = namedSnapshot,
) {
  return async (request: IncomingMessage, response: ServerResponse) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', "default-src 'none'");
    const send = (status: number, body: unknown) => {
      response.statusCode = status;
      response.end(JSON.stringify(body));
    };
    const origin = request.headers.origin;
    const remote = request.socket.remoteAddress;
    if (
      !hosts.has(request.headers.host ?? '') ||
      (origin && !origins.has(origin)) ||
      request.headers['sec-fetch-site'] === 'cross-site' ||
      (remote !== '127.0.0.1' && remote !== '::ffff:127.0.0.1')
    )
      return send(403, { error: 'forbidden' });
    if (!workflow) return send(404, { error: 'python-projects-disabled' });
    const authorized = access.authorized(request.headers['x-pockethost-node-owner'], request);
    if (
      await serveNamedPublications(request, response, {
        kind: 'python',
        authorized,
        enabled: true,
        intent: 'owned-python-project',
        serialize: (job) => workflow.serializePublication(job),
      })
    )
      return;
    if (
      await serveRecoverySettings(request, response, {
        kind: 'python',
        intent: 'owned-python-project',
        authorized,
        enabled: true,
        settings: (id, change) => workflow.recoverySettings(id, change),
      })
    )
      return;
    const archives = workflow.archiveAccess();
    if (
      await serveProjectBackups(request, response, {
        kind: 'python',
        authorized,
        enabled: true,
        intent: 'owned-python-project',
        serialize: archives.serialize,
        capture: archives.backup,
      })
    )
      return;
    if (await serveRetainedArchives(request, response, authorized, archives)) return;
    const route = request.url ?? '';
    const match =
      /^\/(python-[a-f0-9]{32})(?:\/(stage|prepare|provision|select|select-stored|start|stop|restart|rollback|archive|recover-start|publication|publish-public|unpublish-public))?$/.exec(
        route,
      );
    const id = match?.[1];
    const action = match?.[2];
    const backup =
      /^\/(python-[a-f0-9]{32})\/snapshots(?:\/(snapshot-[a-f0-9]{32})\/(verify|stage))?$/.exec(
        route,
      );
    try {
      if (request.method === 'GET') {
        if (route === '/owner-session')
          return send(200, {
            configured: access.configured,
            authorized,
            mode: access.mode,
          });
        if (route === '/')
          return send(200, { projects: await workflow.list(), accessMode: access.mode });
        if (route === '/publication' || (id && action === 'publication')) {
          if (!authorized) return send(403, { error: 'owner-access-required' });
          const result = await workflow.publication(id);
          return send(200, { ...result, named: await readNamed('python', result.enabled) });
        }
        if (id && !action) return send(200, { project: await workflow.status(id) });
        const traffic = /^\/(python-[a-f0-9]{32})\/traffic(?:\?[^#]*)?$/.exec(route);
        if (traffic?.[1]) return send(200, await workflow.traffic(traffic[1], route));
        const logs = /^\/(python-[a-f0-9]{32})\/logs$/.exec(route);
        if (logs?.[1]) {
          if (!authorized) return send(403, { error: 'owner-access-required' });
          return send(200, { logs: workflow.logs(logs[1]) });
        }
        const health = /^\/(python-[a-f0-9]{32})\/health$/.exec(route);
        if (health?.[1]) {
          if (!authorized) return send(403, { error: 'owner-access-required' });
          return send(200, { health: await workflow.health(health[1]) });
        }
        if (backup?.[1] && !backup[2]) {
          if (!authorized) return send(403, { error: 'mutation-not-authorized' });
          return send(200, { snapshots: workflow.snapshots(backup[1]) });
        }
        const releases = /^\/(python-[a-f0-9]{32})\/releases(?:\/(r-[a-f0-9]{32}))?$/.exec(route);
        if (releases?.[1]) {
          if (releases[2])
            return send(200, { release: workflow.release(releases[1], releases[2]) });
          return send(200, await workflow.releases(releases[1]));
        }
        return send(404, { error: 'not-found' });
      }
      if (
        request.method !== 'POST' ||
        (route !== '/' && route !== '/github/preview' && (!id || !action) && !backup)
      )
        return send(404, { error: 'not-found' });
      if (
        !origin ||
        !origins.has(origin) ||
        request.headers['x-pockethost-intent'] !== 'owned-python-project' ||
        !authorized
      )
        return send(403, { error: 'mutation-not-authorized' });
      const value = await readJson(request);
      if (route === '/') {
        const body = object(value, ['name']);
        return send(201, { project: await workflow.create(body.name) });
      }
      if (route === '/github/preview')
        return send(200, { preview: await workflow.preview(source(object(value, sourceKeys))) });
      if (backup?.[1]) {
        if (!backup[2]) {
          const body = object(value, ['expectedRelease', 'approved']);
          return send(201, {
            snapshot: await workflow.captureSnapshot(
              backup[1],
              text(body.expectedRelease, release),
              approved(body.approved),
            ),
          });
        }
        const snapshot = text(backup[2], snapshotId);
        if (backup[3] === 'verify') {
          object(value, []);
          return send(200, { snapshot: await workflow.verifySnapshot(backup[1], snapshot) });
        }
        const body = object(value, ['approved']);
        return send(200, {
          snapshot: await workflow.stageSnapshot(backup[1], snapshot, approved(body.approved)),
        });
      }
      if (!id) throw new RangeError('Missing Python project');
      if (action === 'publish-public' || action === 'unpublish-public') {
        approved(object(value, ['approved']).approved);
        return send(200, await workflow.publicationAction(id, action === 'publish-public'));
      }
      if (action === 'archive') {
        const hasActive =
          value !== null &&
          typeof value === 'object' &&
          Object.hasOwn(value, 'expectedActiveRelease');
        const body = object(value, [
          'expectedName',
          'expectedCreatedAt',
          'expectedCandidate',
          'approved',
          ...(hasActive ? ['expectedActiveRelease'] : []),
        ]);
        return send(
          200,
          await workflow.archive(
            id,
            text(body.expectedName, /^.{2,60}$/u),
            text(body.expectedCreatedAt, /^\d{4}-\d\d-\d\dT[0-9:.]+Z$/),
            approved(body.approved),
            body.expectedCandidate === null ? null : text(body.expectedCandidate, release),
            hasActive ? text(body.expectedActiveRelease, release) : null,
          ),
        );
      }
      if (action === 'stage') {
        const body = object(value, [
          ...sourceKeys,
          'expectedCandidate',
          'runtime',
          'http',
          'data',
          'frontend',
          'environment',
        ]);
        const environment = body.environment;
        if (
          !environment ||
          typeof environment !== 'object' ||
          Array.isArray(environment) ||
          Object.values(environment).some((item) => typeof item !== 'string') ||
          (body.frontend !== null &&
            (!body.frontend || typeof body.frontend !== 'object' || Array.isArray(body.frontend)))
        )
          throw new RangeError('Invalid Python application settings');
        const project = await workflow.stage(id, {
          ...source(body),
          expectedCandidate:
            body.expectedCandidate === null ? null : text(body.expectedCandidate, release),
          runtime: body.runtime,
          http: body.http,
          data: body.data,
          frontend: body.frontend as Parameters<PythonProjectWorkflow['stage']>[1]['frontend'],
          environment: environment as Record<string, string>,
        });
        return send(200, { project });
      }
      if (action === 'prepare') {
        const body = object(value, ['release', 'approved']);
        return send(200, {
          project: await workflow.prepare(id, text(body.release, release), approved(body.approved)),
        });
      }
      if (action === 'provision') {
        const body = object(value, ['release', 'directories', 'approved']);
        if (
          !Array.isArray(body.directories) ||
          body.directories.length > 32 ||
          body.directories.some((entry) => typeof entry !== 'string')
        )
          throw new RangeError('Invalid Python data directories');
        return send(200, {
          project: await workflow.provision(
            id,
            text(body.release, release),
            body.directories as string[],
            approved(body.approved),
          ),
        });
      }
      if (action === 'select-stored') {
        const body = object(value, ['release', 'expectedRelease', 'compatibleData']);
        return send(200, {
          project: await workflow.selectStored(
            id,
            text(body.release, release),
            text(body.expectedRelease, release),
            approved(body.compatibleData),
          ),
        });
      }
      if (action === 'select') {
        const body = object(value, ['release', 'compatibleData', 'initialize']);
        if (typeof body.initialize !== 'boolean') throw new RangeError('Invalid initialization');
        return send(200, {
          project: await workflow.select(
            id,
            text(body.release, release),
            approved(body.compatibleData),
            body.initialize,
          ),
        });
      }
      if (
        action === 'recover-start' ||
        action === 'start' ||
        action === 'stop' ||
        action === 'restart' ||
        action === 'rollback'
      ) {
        const body = object(value, ['expectedRelease', 'approved']);
        return send(200, {
          project: await workflow.lifecycle(
            id,
            action,
            text(body.expectedRelease, release),
            approved(body.approved),
          ),
        });
      }
      return send(404, { error: 'not-found' });
    } catch (error) {
      const invalid = error instanceof RangeError || error instanceof SyntaxError;
      return send(invalid ? 400 : 409, {
        error: invalid ? 'invalid-python-project-input' : 'python-project-operation-refused',
      });
    }
  };
}
