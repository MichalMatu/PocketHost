import { after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { nodeProjectApi } from '../../../apps/admin/plugins/node-project-api.ts';
import { NamedPublicationStore } from '../../../src/modules/host/named-publication-store.ts';

// Named publication runtime captures its private directory at module import.
// Keep these isolated Node HTTP fixtures independent of the actual A8 registry.
const namedStore = mock.method(NamedPublicationStore.prototype, 'read', () => null);
after(() => namedStore.mock.restore());

export const TOKEN = 'A'.repeat(40);
export const PREFIX = '/data/data/com.termux/files/usr';
const envKeys = [
  'HOME',
  'POCKETHOST_ENABLE_OWNED_SITE_DEV',
  'POCKETHOST_ENABLE_NODE_HOSTING_DEV',
  'POCKETHOST_ENABLE_NODE_RUNTIME_DEV',
  'POCKETHOST_ENABLE_NODE_PUBLIC_DEV',
  'POCKETHOST_NODE_ACCESS_MODE',
  'POCKETHOST_NODE_OWNER_TOKEN',
];
export const source = {
  packageJson: { name: 'node-e2e', version: '1.0.0', scripts: { start: 'node server.mjs' } },
  packageLock: {
    name: 'node-e2e',
    version: '1.0.0',
    lockfileVersion: 3,
    packages: { '': { name: 'node-e2e', version: '1.0.0' } },
  },
  serverSource:
    "import http from 'node:http'; http.createServer((q,r)=>{if(q.url==='/__pockethost/ready')r.setHeader('X-PocketHost-Ready',process.env.POCKETHOST_READINESS_NONCE);r.end('fixture');}).listen(Number(process.env.PORT),'127.0.0.1');",
};
export function approval(project, active = null) {
  return {
    approved: true,
    expectedRevision: project.deploymentCount,
    expectedCandidate: project.candidateRelease,
    expectedActiveRelease: active,
  };
}
async function stopFixtureSupervisor(supervisor) {
  if (supervisor?.pid) {
    const exited =
      supervisor.exitCode === null && supervisor.signalCode === null
        ? once(supervisor, 'exit')
        : null;
    try {
      process.kill(-supervisor.pid, 'SIGTERM');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
    if (exited) await exited;
  }
}

export async function fixture(mode, secret, fn, publications, publicEnabled = false) {
  const previous = envKeys.map((key) => process.env[key]);
  const home = mkdtempSync(path.join(os.tmpdir(), 'ph-node-remove-'));
  const serviceRoot = path.join(home, 'services');
  const logRoot = path.join(home, 'logs');
  const root = path.join(home, 'PocketHost-NodeProjects');
  mkdirSync(serviceRoot, { mode: 0o700 });
  mkdirSync(logRoot, { mode: 0o700 });
  process.env.HOME = home;
  process.env.POCKETHOST_ENABLE_OWNED_SITE_DEV = '1';
  process.env.POCKETHOST_ENABLE_NODE_HOSTING_DEV = '1';
  process.env.POCKETHOST_ENABLE_NODE_RUNTIME_DEV = '1';
  if (publicEnabled) process.env.POCKETHOST_ENABLE_NODE_PUBLIC_DEV = '1';
  else delete process.env.POCKETHOST_ENABLE_NODE_PUBLIC_DEV;
  process.env.POCKETHOST_NODE_ACCESS_MODE = mode;
  process.env.POCKETHOST_NODE_OWNER_TOKEN = secret;
  let handler;
  nodeProjectApi({ serviceRoot, logRoot, publications }).configureServer({
    middlewares: {
      use(_route, callback) {
        handler = callback;
      },
    },
  });
  const server = createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch(() => {
      res.statusCode = 500;
      res.end('{}');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const call = (route, body, headers = {}, method = body === undefined ? 'GET' : 'POST') =>
    new Promise((resolve, reject) => {
      const payload = body === undefined ? undefined : JSON.stringify(body);
      const req = request(
        {
          hostname: '127.0.0.1',
          port: server.address().port,
          path: route,
          method,
          headers: {
            host: '127.0.0.1:8787',
            connection: 'close',
            ...(payload === undefined
              ? {}
              : {
                  origin: 'http://127.0.0.1:8787',
                  'x-pockethost-intent': 'owned-node-project',
                  'content-type': 'application/json',
                  'content-length': Buffer.byteLength(payload),
                }),
            ...headers,
          },
        },
        (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => {
            try {
              resolve({
                status: res.statusCode,
                body: JSON.parse(Buffer.concat(chunks).toString()),
              });
            } catch (error) {
              reject(error);
            }
          });
        },
      );
      req.on('error', reject);
      req.setTimeout(90000, () => req.destroy(new Error('Fixture HTTP timeout')));
      req.end(payload);
    });
  let supervisor;
  let testFailure;
  let cleanupFailure;
  let failed = false;
  let cleanupFailed = false;
  try {
    await fn({
      call,
      handler,
      home,
      root,
      serviceRoot,
      logRoot,
      startSupervisor() {
        assert.equal(process.env.HOME, home);
        supervisor = spawn(PREFIX + '/bin/runsvdir', [serviceRoot], {
          detached: true,
          stdio: 'ignore',
          cwd: home,
        });
        return once(supervisor, 'spawn');
      },
    });
  } catch (error) {
    failed = true;
    testFailure = error;
  } finally {
    try {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await stopFixtureSupervisor(supervisor);
      if (publicEnabled && publications) {
        await Promise.allSettled(
          publications
            .statuses()
            .filter((s) => !['stopped', 'failed'].includes(s.state))
            .map((s) => publications.stop(s.siteId)),
        );
      }
      // Only the private mkdtemp fixture. runsv descendants may finish writing
      // their final status after runsvdir exits; use bounded filesystem retries.
      rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    } catch (cleanupError) {
      cleanupFailed = true;
      cleanupFailure = cleanupError;
    } finally {
      envKeys.forEach((key, i) => {
        if (previous[i] === undefined) delete process.env[key];
        else process.env[key] = previous[i];
      });
    }
  }
  if (failed && cleanupFailed)
    throw new AggregateError([testFailure, cleanupFailure], 'Fixture assertion and cleanup failed');
  if (failed) throw testFailure;
  if (cleanupFailed) throw cleanupFailure;
}
