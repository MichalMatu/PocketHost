import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const ID = /^site-[a-f0-9]{32}$/;
const URL = /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.trycloudflare\.com$/;
const STATES = ['stopped', 'starting', 'url-assigned', 'stopping', 'failed', 'unknown'];
const WORKER = path.resolve(import.meta.dirname, 'quick-tunnel-worker.mjs');
const absent = (siteId = null) => ({ siteId, state: 'stopped', url: null, reason: null });

/** A private local capability, independent of the panel PID and source revision.
 * Abstract Unix sockets disappear on owner exit, without stale socket unlinking.
 * No TCP listener, public control endpoint or PID-based process adoption. */
export function publicationControl(create = false) {
  const folder = path.join(os.homedir(), '.local/state/pockethost/publication-control');
  const key = path.join(folder, 'key');
  if (create) mkdirSync(folder, { recursive: true, mode: 0o700 });
  let info;
  try {
    info = lstatSync(folder);
  } catch (error) {
    if (!create && error.code === 'ENOENT') return null;
    throw error;
  }
  if (
    !info.isDirectory() ||
    info.isSymbolicLink() ||
    realpathSync(folder) !== folder ||
    info.uid !== process.getuid() ||
    (info.mode & 0o777) !== 0o700
  ) {
    throw new Error('Invalid publication control directory');
  }
  if (create) {
    try {
      writeFileSync(key, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  try {
    info = lstatSync(key);
  } catch (error) {
    if (!create && error.code === 'ENOENT') return null;
    throw error;
  }
  if (
    !info.isFile() ||
    info.isSymbolicLink() ||
    info.uid !== process.getuid() ||
    info.nlink !== 1 ||
    info.size !== 64 ||
    (info.mode & 0o777) !== 0o600
  ) {
    throw new Error('Invalid publication control key');
  }
  const secret = readFileSync(key, 'utf8');
  if (!/^[a-f0-9]{64}$/.test(secret)) throw new Error('Invalid publication control key');
  return {
    socketPath: '\0pockethost-public-' + createHash('sha256').update(secret).digest('hex'),
    secret,
  };
}

function launchWorker() {
  const child = spawn(process.execPath, [WORKER], {
    cwd: os.homedir(),
    detached: true,
    stdio: 'ignore',
    env: { HOME: os.homedir(), PATH: process.env.PATH ?? '' },
  });
  child.on('error', () => undefined);
  child.unref();
}

function validStatus(value) {
  return (
    value &&
    typeof value === 'object' &&
    (value.siteId === null || (typeof value.siteId === 'string' && ID.test(value.siteId))) &&
    STATES.includes(value.state) &&
    (value.reason === null || (typeof value.reason === 'string' && value.reason.length <= 80)) &&
    (value.state === 'url-assigned'
      ? typeof value.url === 'string' &&
        URL.test(value.url) &&
        value.url !== 'https://api.trycloudflare.com'
      : value.url === null)
  );
}

function rpc(control, route, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        socketPath: control.socketPath,
        path: route,
        method,
        agent: false,
        headers: { 'x-publication-control': control.secret },
        signal: AbortSignal.timeout(method === 'GET' ? 2000 : 20000),
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
          if (body.length > 16384) req.destroy(new Error('Invalid publication reply size'));
        });
        res.once('error', reject);
        res.once('end', () => {
          try {
            if (res.statusCode !== 200) throw new Error('Publication worker rejected request');
            resolve(JSON.parse(body));
          } catch (error) {
            reject(error);
          }
        });
      },
    );
    req.once('error', reject);
    req.end();
  });
}

async function readOrAbsent(control, route, fallback) {
  if (!control) return fallback;
  try {
    return await rpc(control, route);
  } catch (error) {
    if (error.code === 'ECONNREFUSED' || error.code === 'ENOENT') return fallback;
    throw error;
  }
}

function checked(value, siteId) {
  if (!validStatus(value) || (siteId !== undefined && value.siteId !== siteId))
    throw new Error('Invalid publication worker status');
  return value;
}

/** Panel-side client. Only explicit Publish may launch the independent worker. */
export class DetachedQuickTunnelRegistry {
  constructor({ control = publicationControl, launch = launchWorker } = {}) {
    this.control = control;
    this.launch = launch;
  }

  async status(siteId) {
    if (siteId !== undefined && !ID.test(siteId)) throw new RangeError('Invalid site identity');
    const route = siteId === undefined ? '/status' : '/status/' + siteId;
    return checked(await readOrAbsent(this.control(), route, absent(siteId)), siteId);
  }

  async statuses() {
    const values = await readOrAbsent(this.control(), '/statuses', []);
    if (
      !Array.isArray(values) ||
      values.length > 8 ||
      !values.every((value) => validStatus(value) && value.siteId !== null) ||
      new Set(values.map((value) => value.siteId)).size !== values.length
    ) {
      throw new Error('Invalid publication worker inventory');
    }
    return values;
  }

  async start(siteId) {
    if (!ID.test(siteId)) throw new RangeError('Invalid site identity');
    const control = this.control(true);
    const missing = Symbol('worker-absent');
    let status = await readOrAbsent(control, '/status', missing);
    if (status === missing) {
      this.launch();
      const deadline = Date.now() + 5000;
      do {
        await delay(50);
        status = await readOrAbsent(control, '/status', missing);
      } while (status === missing && Date.now() < deadline);
    }
    checked(status);
    // Never replay a mutation on timeout or lost receipt.
    return checked(await rpc(control, '/start/' + siteId, 'POST'), siteId);
  }

  async stop(siteId) {
    if (!ID.test(siteId)) throw new RangeError('Invalid site identity');
    const control = this.control();
    if (!control) throw new Error('No matching owned session');
    return checked(await rpc(control, '/stop/' + siteId, 'POST'), siteId);
  }
}

/** Worker-side local IPC. Kernel bind exclusivity permits exactly one registry. */
export async function serveQuickTunnelRegistry(registry, control) {
  let writes = Promise.resolve();
  const server = createServer(async (req, res) => {
    res.setHeader('content-type', 'application/json');
    const reply = (code, value) => {
      res.statusCode = code;
      res.end(JSON.stringify(value));
    };
    if (req.headers['x-publication-control'] !== control.secret) {
      reply(403, { error: 'forbidden' });
      return;
    }
    const match = /^\/(status|start|stop)\/(site-[a-f0-9]{32})$/.exec(req.url ?? '');
    try {
      if (req.method === 'GET') {
        if (req.url === '/statuses') return reply(200, registry.statuses());
        if (req.url === '/status') return reply(200, registry.status());
        if (match?.[1] === 'status') return reply(200, registry.status(match[2]));
      } else if (
        req.method === 'POST' &&
        match &&
        ['start', 'stop'].includes(match[1]) &&
        req.headers['transfer-encoding'] === undefined &&
        [undefined, '0'].includes(req.headers['content-length'])
      ) {
        const run = () => registry[match[1]](match[2]);
        const result = writes.then(run, run);
        writes = result.then(
          () => undefined,
          () => undefined,
        );
        return reply(200, await result);
      }
      reply(404, { error: 'unknown-operation' });
    } catch {
      reply(409, { error: 'publication-rejected' });
    }
  });
  server.requestTimeout = 20000;
  server.headersTimeout = 5000;
  server.keepAliveTimeout = 1000;
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(control.socketPath, () => {
      server.off('error', reject);
      resolve();
    });
  });
  return server;
}
