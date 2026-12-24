import { createPublicKey, type KeyObject } from 'node:crypto';

const maximumBytes = 64 * 1024;
const freshForMs = 5 * 60 * 1000;
const refreshBackoffMs = 30 * 1000;
const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
const base64Url = /^[A-Za-z0-9_-]+$/;

interface KeyLoaderOptions {
  issuer: string;
  request?: typeof fetch;
  clock?: () => number;
}

async function parseKeySet(response: Response) {
  if (!response.ok || !response.body) throw new Error('Keys unavailable');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > maximumBytes) throw new Error('Key response too large');
      chunks.push(chunk.value);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
  const value: unknown = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)),
  );
  const entries = (value as { keys?: unknown } | null)?.keys;
  if (!Array.isArray(entries) || entries.length === 0 || entries.length > 12) {
    throw new Error('Invalid key set');
  }
  const keys = new Map<string, KeyObject>();
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('Invalid key');
    const { kid, kty, alg, use, n, e } = entry;
    if (
      typeof kid !== 'string' ||
      !idPattern.test(kid) ||
      keys.has(kid) ||
      kty !== 'RSA' ||
      (alg !== undefined && alg !== 'RS256') ||
      (use !== undefined && use !== 'sig') ||
      typeof n !== 'string' ||
      n.length < 340 ||
      n.length > 1400 ||
      !base64Url.test(n) ||
      typeof e !== 'string' ||
      e.length > 12 ||
      !base64Url.test(e)
    )
      throw new Error('Invalid key');
    const key = createPublicKey({ format: 'jwk', key: { kty, n, e } });
    if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) {
      throw new Error('Weak key');
    }
    keys.set(kid, key);
  }
  return keys;
}

/** An origin-pinned key loader. Construct once per verifier, not once per request. */
export function createRemoteAccessKeyLoader({
  issuer,
  request = fetch,
  clock = Date.now,
}: KeyLoaderOptions) {
  if (!/^https:\/\/[a-z0-9][a-z0-9-]*\.cloudflareaccess\.com$/.test(issuer)) {
    throw new Error('Invalid Access issuer');
  }
  const endpoint = issuer + '/cdn-cgi/access/certs';
  let cached = new Map<string, KeyObject>();
  let expiresAt = 0;
  let nextAttempt = 0;
  let loading: Promise<void> | undefined;
  const refresh = async () => {
    try {
      const response = await request(endpoint, {
        method: 'GET',
        redirect: 'error',
        cache: 'no-store',
        credentials: 'omit',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(3000),
      });
      const next = await parseKeySet(response);
      cached = next;
      expiresAt = clock() + freshForMs;
    } catch {
      // Keep only a still-fresh successful set; never extend its lifetime after an error.
    }
  };
  return async (kid: string): Promise<KeyObject | undefined> => {
    if (!idPattern.test(kid)) return undefined;
    const now = clock();
    if (now < expiresAt && cached.has(kid)) return cached.get(kid);
    if (!loading && now >= nextAttempt) {
      nextAttempt = now + refreshBackoffMs;
      loading = refresh().finally(() => {
        loading = undefined;
      });
    }
    if (loading) await loading;
    return clock() < expiresAt ? cached.get(kid) : undefined;
  };
}
