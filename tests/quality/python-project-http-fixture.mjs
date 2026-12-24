import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createPythonProjectHttpApi } from '../../src/modules/host/python-project-http.ts';
import { nodeOwnerAccess } from '../../src/modules/host/node-owner-access.ts';
import { PythonProjectHost } from '../../src/modules/host/python-project-host.ts';
import { PythonProjectRuntime } from '../../src/modules/host/python-project-runtime.ts';
import { PythonProjectWorkflow } from '../../src/modules/host/python-project-workflow.ts';

export const token = 'a'.repeat(48);
export const selection = { repository: 'owner/repo', commit: 'a'.repeat(40), directory: '' };
const headers = {
  origin: 'http://127.0.0.1:8787',
  'x-pockethost-intent': 'owned-python-project',
  'x-pockethost-node-owner': token,
};

export async function fixture(
  t,
  enabled = true,
  mode = 'protected',
  publications = null,
  runtimeOptions = {},
) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'python-http-'));
  const projectRoot = path.join(root, 'projects');
  for (const dir of ['services', 'logs']) mkdirSync(path.join(root, dir), { mode: 0o700 });
  const projects = new PythonProjectHost(projectRoot);
  const runtime = new PythonProjectRuntime({
    projectRoot,
    snapshotRoot: path.join(root, 'snapshots'),
    serviceRoot: path.join(root, 'services'),
    logRoot: path.join(root, 'logs'),
    registerFile: path.join(root, 'registry.json'),
    container: 'pockethost-python-qa',
    ...runtimeOptions,
  });
  const calls = [];
  const account = {
    async previewPythonSource(repository, commit, directory) {
      calls.push('preview');
      return { repository, commit, directory, plan: null };
    },
    async readPythonSource(repository, commit, directory) {
      calls.push('read');
      return { repository, commit, directory, files: { 'server.py': Buffer.from('print(1)') } };
    },
  };
  const workflow = new PythonProjectWorkflow(
    projects,
    runtime,
    'pockethost-python-qa',
    account,
    publications,
  );
  const handler = createPythonProjectHttpApi(
    enabled ? workflow : null,
    nodeOwnerAccess(mode, token),
    async (kind, available) => {
      assert.equal(kind, 'python');
      return { publications: [], enabled: available, tunnel: null };
    },
  );
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    rmSync(root, { recursive: true, force: true });
  });
  const call = (route, body, extra = {}, method = body === undefined ? 'GET' : 'POST') =>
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
                  ...headers,
                  'content-type': 'application/json',
                  'content-length': Buffer.byteLength(payload),
                }),
            ...extra,
          },
        },
        (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('error', reject);
          res.on('end', () => {
            try {
              resolve({
                status: res.statusCode,
                body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
              });
            } catch (error) {
              reject(error);
            }
          });
        },
      );
      req.on('error', reject);
      req.setTimeout(5000, () => req.destroy(new Error('Python HTTP fixture timeout')));
      req.end(payload);
    });
  return { call, calls, projects, runtime, root, projectRoot, account };
}
