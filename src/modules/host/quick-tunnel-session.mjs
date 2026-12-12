import { spawn } from 'node:child_process';
import { lookup, Resolver } from 'node:dns';
import { request } from 'node:https';
import { lstatSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { startPublicNodeOrigin, startPublicPythonOrigin } from './public-node-origin.mjs';
import { startPublicStaticOrigin } from './public-static-origin.mjs';
import { lookupHostedSite } from './site-fleet-proxy.mjs';

const SITE_ID = /^site-[a-f0-9]{32}$/;
const NODE_ID = /^node-[a-f0-9]{32}$/;
const PYTHON_ID = /^python-[a-f0-9]{32}$/;
const URL = /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.trycloudflare\.com$/;
const BINARY = '/data/data/com.termux/files/usr/bin/cloudflared';

function identityPattern(kind) {
  if (kind === 'site') return SITE_ID;
  if (kind === 'node') return NODE_ID;
  if (kind === 'python') return PYTHON_ID;
  throw new RangeError('Invalid publication kind');
}

/** Only the dedicated URL row in cloudflared's startup table is accepted. */
export function quickTunnelUrl(line) {
  if (typeof line !== 'string' || line.length > 4096) return null;
  const match = /(?:^|\|\s*)(https:\/\/[a-z0-9-]+\.trycloudflare\.com)\s*\|?\s*$/.exec(line.trim());
  if (!match || !URL.test(match[1]) || match[1] === 'https://api.trycloudflare.com') return null;
  return match[1];
}

function launchConnector(port) {
  const info = lstatSync(BINARY);
  if (!info.isFile() || info.isSymbolicLink() || !(info.mode & 0o111))
    throw new Error('cloudflared unavailable');
  const dir = mkdtempSync('/data/data/com.termux/files/usr/tmp/pockethost-quick-');
  try {
    const config = path.join(dir, 'config.yml');
    writeFileSync(config, '{}\n', { mode: 0o600, flag: 'wx' });
    const child = spawn(
      BINARY,
      [
        'tunnel',
        '--config',
        config,
        '--no-autoupdate',
        '--url',
        'http://127.0.0.1:' + port,
        '--metrics',
        '127.0.0.1:0',
      ],
      {
        cwd: dir,
        env: {
          HOME: dir,
          PATH: '/data/data/com.termux/files/usr/bin',
          TMPDIR: '/data/data/com.termux/files/usr/tmp',
          SSL_CERT_FILE: '/data/data/com.termux/files/usr/etc/tls/cert.pem',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    // Direct child only; no PID discovery, detached workers or restart loop.
    const exit = () => {
      if (child.pid && child.exitCode === null && child.signalCode === null) child.kill();
    };
    process.once('exit', exit);
    child.once('close', () => {
      process.off('exit', exit);
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // A private temporary directory is not a reason to touch another service.
      }
    });
    return child;
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

/** Use ordinary system lookup first; Termux may return ENOTFOUND despite a
 * valid DNS answer. Retry resolution via the configured DNS servers, keeping
 * the original HTTPS hostname, TLS verification and one shared time budget. */
export async function probePublicHttps(
  url,
  signal,
  {
    requestHttps = request,
    systemLookup = lookup,
    createResolver = () => new Resolver({ timeout: 3000, tries: 1 }),
  } = {},
) {
  if (quickTunnelUrl(url) !== url) return false;
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(4000)]);
  bounded.throwIfAborted();
  let resolver;
  const cancel = () => resolver?.cancel();
  bounded.addEventListener('abort', cancel, { once: true });
  try {
    return await new Promise((resolve, reject) => {
      const req = requestHttps(
        url,
        {
          method: 'HEAD',
          headers: { 'Cache-Control': 'no-cache' },
          agent: false,
          rejectUnauthorized: true,
          signal: bounded,
          lookup(hostname, options, callback) {
            systemLookup(hostname, options, (error, address, family) => {
              if (!error) return callback(null, address, family);
              if (
                bounded.aborted ||
                !['ENOTFOUND', 'EAI_AGAIN'].includes(error.code) ||
                options.family === 6
              ) {
                return callback(error);
              }
              resolver = createResolver();
              resolver.resolve4(hostname, (failure, addresses) => {
                if (failure || !addresses?.length || bounded.aborted) {
                  return callback(failure ?? error);
                }
                if (options.all) {
                  return callback(
                    null,
                    addresses.map((address) => ({ address, family: 4 })),
                  );
                }
                callback(null, addresses[0], 4);
              });
            });
          },
        },
        (response) => {
          response.resume();
          resolve(response.statusCode === 200);
        },
      );
      req.once('error', reject);
      req.end();
    });
  } finally {
    bounded.removeEventListener('abort', cancel);
    cancel();
  }
}

function closeOrigin(server) {
  server.close();
  server.closeAllConnections();
}

/**
 * In-memory CF1 session owned by the independent publication worker.
 * URL assignment alone is not public readiness; a bounded HEAD verifies reachability.
 * The caller must explicitly choose an owned site; a fake child is used in QA.
 */
export class QuickTunnelSession {
  #session = null;
  #last = { siteId: null, state: 'stopped', url: null, reason: null };

  constructor({
    kind = 'site',
    resolveSite = lookupHostedSite,
    resolveOwnedNode,
    resolveOwnedPython,
    openOrigin = kind === 'node'
      ? startPublicNodeOrigin
      : kind === 'python'
        ? startPublicPythonOrigin
        : startPublicStaticOrigin,
    launch = launchConnector,
    probeHttps = probePublicHttps,
    startupMs = 20000,
    readinessMs = 45000,
    readinessIntervalMs = 1000,
    stopMs = 5000,
  } = {}) {
    if (!Number.isSafeInteger(startupMs) || startupMs < 1 || startupMs > 25000)
      throw new RangeError('Invalid startup deadline');
    if (!Number.isSafeInteger(stopMs) || stopMs < 1 || stopMs > 10000)
      throw new RangeError('Invalid stop deadline');
    if (!Number.isSafeInteger(readinessMs) || readinessMs < 1 || readinessMs > 45000)
      throw new RangeError('Invalid public readiness deadline');
    if (
      !Number.isSafeInteger(readinessIntervalMs) ||
      readinessIntervalMs < 1 ||
      readinessIntervalMs > 5000
    )
      throw new RangeError('Invalid public readiness interval');
    this.probeHttps = probeHttps;
    this.readinessMs = readinessMs;
    this.readinessIntervalMs = readinessIntervalMs;
    this.identity = identityPattern(kind);
    if (kind === 'node' && typeof resolveOwnedNode !== 'function')
      throw new TypeError('Node publication requires an owned target resolver');
    if (kind === 'python' && typeof resolveOwnedPython !== 'function')
      throw new TypeError('Python publication requires an owned target resolver');
    this.kind = kind;
    this.resolveOwnedNode = resolveOwnedNode;
    this.resolveOwnedPython = resolveOwnedPython;
    this.resolveSite = resolveSite;
    this.openOrigin = openOrigin;
    this.launch = launch;
    this.startupMs = startupMs;
    this.stopMs = stopMs;
  }

  status() {
    return { ...this.#last };
  }

  #state(session, state, reason = null, url = null) {
    if (this.#session === session) this.#last = { siteId: session.siteId, state, reason, url };
  }

  #finish(session, state, reason) {
    clearTimeout(session.timer);
    clearTimeout(session.readinessRetry);
    session.readinessAbort?.abort();
    if (session.origin) closeOrigin(session.origin);
    session.origin = null;
    this.#state(session, state, reason);
    if (this.#session === session) this.#session = null;
    session.done();
  }

  #stop(session, reason) {
    if (this.#session !== session) return;
    session.stopping = true;
    session.reason = reason;
    clearTimeout(session.timer);
    clearTimeout(session.readinessRetry);
    session.readinessAbort?.abort();
    if (session.origin) closeOrigin(session.origin);
    session.origin = null;
    this.#state(session, 'stopping', reason);
    const child = session.child;
    if (!child) return; // An in-flight origin creation completes before cleanup.
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      try {
        child.kill('SIGTERM');
      } catch {
        this.#state(session, 'unknown', 'stop-unconfirmed');
      }
    }
    session.timer = setTimeout(() => {
      this.#state(session, 'unknown', 'stop-unconfirmed');
      session.done();
    }, this.stopMs);
    session.timer.unref();
  }

  #verifyReadiness(session, url) {
    clearTimeout(session.timer);
    const controller = new AbortController();
    session.readinessAbort = controller;
    this.#state(session, 'url-assigned', 'public-https-checking', url);
    const deadline = Date.now() + this.readinessMs;
    const current = () =>
      this.#session === session && !session.stopping && !controller.signal.aborted;
    const finish = (verified) => {
      if (!current()) return;
      clearTimeout(session.timer);
      clearTimeout(session.readinessRetry);
      controller.abort();
      this.#state(
        session,
        'url-assigned',
        verified ? 'public-https-verified' : 'public-https-unconfirmed',
        url,
      );
    };
    // Make the validated URL available immediately. Probe in the background;
    // a DNS/edge delay must not hide it or disturb a healthy sibling.
    session.timer = setTimeout(() => finish(false), this.readinessMs);
    session.timer.unref();
    const attempt = async () => {
      if (!current()) return;
      let verified = false;
      try {
        verified = await this.probeHttps(url, controller.signal);
      } catch {
        // DNS propagation and edge startup can temporarily fail.
      }
      if (!current()) return;
      if (verified) {
        finish(true);
      } else {
        const remaining = deadline - Date.now();
        if (remaining <= 0) finish(false);
        else {
          session.readinessRetry = setTimeout(
            () => void attempt(),
            Math.min(this.readinessIntervalMs, remaining),
          );
          session.readinessRetry.unref();
        }
      }
    };
    void attempt();
  }

  async start(siteId) {
    if (!this.identity.test(siteId)) throw new RangeError('Invalid site identity');
    if (this.#session) throw new Error('An owned Quick Tunnel session already exists');
    if (this.kind === 'site' && !this.resolveSite('/h2/' + siteId + '/'))
      throw new Error('Owned site is not running');
    const session = {
      siteId,
      origin: null,
      child: null,
      timer: undefined,
      readinessAbort: null,
      readinessRetry: undefined,
      stopping: false,
      reason: null,
      done: null,
      settled: null,
    };
    session.settled = new Promise((resolve) => {
      session.done = resolve;
    });
    this.#session = session;
    this.#state(session, 'starting', 'starting-tunnel');
    try {
      if (this.kind !== 'site') {
        const resolveOwned = this.kind === 'node' ? this.resolveOwnedNode : this.resolveOwnedPython;
        const target = await resolveOwned(siteId);
        if (session.stopping) {
          this.#finish(session, 'stopped', null);
          return this.status();
        }
        if (
          target?.projectId !== siteId ||
          !Number.isSafeInteger(target.port) ||
          target.port < 1024 ||
          target.port > 65535
        ) {
          this.#finish(session, 'failed', 'owned-' + this.kind + '-not-running');
          return this.status();
        }
        session.origin = await this.openOrigin({
          projectId: siteId,
          ...(this.kind === 'node'
            ? { resolveOwnedNode: resolveOwned }
            : { resolveOwnedPython: resolveOwned }),
        });
      } else {
        session.origin = await this.openOrigin({ siteId, resolveSite: this.resolveSite });
      }
      if (session.stopping) {
        this.#finish(session, 'stopped', null);
        return this.status();
      }
      const address = session.origin.address();
      if (!address || address.address !== '127.0.0.1' || !Number.isSafeInteger(address.port))
        throw new Error('Unexpected origin address');
      const child = this.launch(address.port);
      session.child = child;
      this.#state(session, 'starting', 'waiting-public-url');
      child.once('error', () => {
        if (!session.stopping) this.#stop(session, 'connector-error');
      });
      child.once('close', () => {
        const reason = session.reason ?? 'connector-exited';
        this.#finish(session, reason === 'unpublished' ? 'stopped' : 'failed', reason);
      });
      for (const stream of [child.stdout, child.stderr]) {
        let line = '';
        let discard = false;
        stream?.on('data', (chunk) => {
          for (const part of String(chunk).split(/(\n)/)) {
            if (part === '\n') {
              const url = discard ? null : quickTunnelUrl(line);
              if (
                url &&
                !session.stopping &&
                !session.readinessAbort &&
                this.#last.state === 'starting'
              ) {
                this.#verifyReadiness(session, url);
              }
              line = '';
              discard = false;
            } else if (!discard && line.length + part.length <= 4096) {
              line += part;
            } else {
              discard = true;
              line = '';
            }
          }
        });
      }
      session.timer = setTimeout(() => this.#stop(session, 'startup-timeout'), this.startupMs);
      session.timer.unref();
    } catch {
      this.#finish(session, 'failed', 'launch-rejected');
    }
    return this.status();
  }

  async stop(siteId) {
    const session = this.#session;
    if (!session || session.siteId !== siteId) throw new Error('No matching owned session');
    if (!session.stopping) this.#stop(session, 'unpublished');
    await session.settled;
    return this.status();
  }
}

/** A bounded collection of independent publications of one fixed kind. */
export class QuickTunnelRegistry {
  #sessions = new Map();

  constructor({ kind = 'site', limit = 8, createSession } = {}) {
    this.identity = identityPattern(kind);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 8)
      throw new RangeError('Invalid static publication limit');
    if (kind !== 'site' && typeof createSession !== 'function')
      throw new TypeError('Application publication requires a session factory');
    this.limit = limit;
    this.createSession = createSession ?? (() => new QuickTunnelSession());
  }

  #active(state) {
    return state !== 'stopped' && state !== 'failed';
  }

  statuses() {
    return Array.from(this.#sessions, ([siteId, session]) => ({
      ...session.status(),
      siteId,
    }));
  }

  status(siteId) {
    if (siteId === undefined) {
      // Compatibility summary: never report stopped while any child is active
      // or has an uncertain stop. The detailed API lists every publication.
      return (
        this.statuses().find((item) => this.#active(item.state)) ?? {
          siteId: null,
          state: 'stopped',
          url: null,
          reason: null,
        }
      );
    }
    if (!this.identity.test(siteId)) throw new RangeError('Invalid site identity');
    const session = this.#sessions.get(siteId);
    return session
      ? { ...session.status(), siteId }
      : { siteId, state: 'stopped', url: null, reason: null };
  }

  async start(siteId) {
    if (!this.identity.test(siteId)) throw new RangeError('Invalid site identity');
    if (this.#active(this.status(siteId).state))
      throw new Error('An owned Quick Tunnel session already exists for this site');
    if (!this.#sessions.has(siteId)) {
      // Keep failure/stopped receipts bounded without ever evicting an
      // active or uncertain connector. A deleted site can leave an old receipt.
      for (const [id, session] of this.#sessions) {
        if (this.#sessions.size < this.limit) break;
        if (!this.#active(session.status().state)) this.#sessions.delete(id);
      }
      if (this.#sessions.size >= this.limit) throw new Error('Static publication limit reached');
      this.#sessions.set(siteId, this.createSession());
    }
    await this.#sessions.get(siteId).start(siteId);
    return this.status(siteId);
  }

  async stop(siteId) {
    if (!this.identity.test(siteId)) throw new RangeError('Invalid site identity');
    const session = this.#sessions.get(siteId);
    if (!session || !this.#active(session.status().state))
      throw new Error('No matching owned session');
    await session.stop(siteId);
    return this.status(siteId);
  }
}

export { DetachedQuickTunnelRegistry } from './quick-tunnel-control.mjs';
