import type { IncomingMessage, ServerResponse } from 'node:http';
import type { PanelAuth } from './panel-auth.ts';
import { startRemotePanelLoopback, type RemotePanelLoopback } from './remote-panel-loopback.ts';

type Options = NonNullable<Parameters<typeof startRemotePanelLoopback>[1]>;
type SiteDispatch = (request: IncomingMessage, response: ServerResponse) => void | Promise<void>;
type Policy = Omit<Options, 'handleScopedSites' | 'policyCurrent'>;
type Dependencies = {
  enabled: boolean;
  readVerifiedPolicy: () => Promise<Policy | null>;
  start?: typeof startRemotePanelLoopback;
  monotonicClock?: () => number;
  scheduleRetry?: (callback: () => void, delayMs: number) => () => void;
};

const VERIFIED_POLICY_MS = 5 * 60 * 1000;
const POLICY_RETRY_MS = 30 * 1000;
const STARTUP_RETRY_MS = 15 * 1000;
const MAX_STARTUP_RETRIES = 2;

function policyIdentity(policy: Policy) {
  return JSON.stringify([
    policy.origin,
    policy.issuer,
    policy.audience,
    [...policy.accounts].sort(),
    policy.builtAdminDirectory,
    policy.port ?? 0,
  ]);
}

/** Requests with a valid assertion alone do not perpetually trust the startup policy.
 * Coalesce lazy refresh, never serve after expiry on a failed or changed verification.
 * Changes to the originally verified owner/route remain a normal re-admission decision.
 */
function currentPolicy(initial: Policy, deps: Dependencies, closed: () => boolean) {
  const identity = policyIdentity(initial);
  const clock = deps.monotonicClock ?? (() => performance.now());
  let validUntil = clock() + VERIFIED_POLICY_MS;
  let retryAfter = 0;
  let pending: Promise<boolean> | undefined;
  return async () => {
    if (closed()) return false;
    const now = clock();
    if (now < validUntil) return true;
    if (pending) return pending;
    if (now < retryAfter) return false;
    const refreshing = (async () => {
      let valid = false;
      try {
        const checked = await deps.readVerifiedPolicy();
        valid = checked !== null && policyIdentity(checked) === identity;
      } catch {
        // Expired verification is never an authorization fallback.
      }
      if (closed()) return false;
      if (valid) {
        validUntil = clock() + VERIFIED_POLICY_MS;
        retryAfter = 0;
        return true;
      }
      retryAfter = clock() + POLICY_RETRY_MS;
      return false;
    })();
    pending = refreshing;
    try {
      return await refreshing;
    } finally {
      if (pending === refreshing) pending = undefined;
    }
  };
}

function scheduleStartupRetry(callback: () => void, delayMs: number) {
  const timer = setTimeout(callback, delayMs);
  timer.unref();
  return () => clearTimeout(timer);
}

/** One local owner for the remote-only listener; never starts without both existing dependencies and verified policy. */
export function createRemotePanelRuntime(deps: Dependencies) {
  let auth: PanelAuth | undefined;
  let dispatch: SiteDispatch | undefined;
  let owned: RemotePanelLoopback | null = null;
  let pending: Promise<RemotePanelLoopback | null> | undefined;
  let closed = false;
  let retryCancel: (() => void) | undefined;
  let retries = 0;
  const start = () => {
    if (!deps.enabled || !auth || !dispatch || closed) return Promise.resolve(null);
    if (pending) return pending;
    const owner = auth;
    const handleScopedSites = dispatch;
    const attempt: Promise<RemotePanelLoopback | null> = (async () => {
      let policy: Policy | null;
      try {
        policy = await deps.readVerifiedPolicy();
      } catch (error) {
        // Null means definitively unverified; only transient read failures retry.
        if (!closed && retries < MAX_STARTUP_RETRIES) {
          retries++;
          retryCancel = (deps.scheduleRetry ?? scheduleStartupRetry)(() => {
            retryCancel = undefined;
            if (closed) return;
            if (pending === attempt) pending = undefined;
            void start().catch(() => undefined);
          }, STARTUP_RETRY_MS);
        }
        throw error;
      }
      if (!policy || closed) return null;
      const started = await (deps.start ?? startRemotePanelLoopback)(owner, {
        ...policy,
        handleScopedSites,
        policyCurrent: currentPolicy(policy, deps, () => closed),
      });
      if (!started) return null;
      if (closed) {
        await started.close();
        return null;
      }
      owned = started;
      return started;
    })();
    pending = attempt;
    return pending;
  };
  return {
    bindPanelAuth(value: PanelAuth) {
      if (auth && auth !== value) throw Error('different panel authentication owner');
      auth = value;
      return start();
    },
    bindSites(value: SiteDispatch) {
      if (dispatch && dispatch !== value) throw Error('different Static fleet owner');
      dispatch = value;
      return start();
    },
    async close() {
      closed = true;
      retryCancel?.();
      retryCancel = undefined;
      if (pending) await pending.catch(() => null);
      const old = owned;
      owned = null;
      if (old) await old.close();
    },
  };
}
