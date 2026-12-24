import { constants, verify, type KeyObject } from 'node:crypto';

interface AccessVerification {
  issuer: string;
  audience: string;
  accounts: readonly string[];
  /** A trusted issuer-key provider; never resolve a URL supplied by a request. */
  lookupKey: (id: string) => Promise<KeyObject | undefined>;
  clock?: () => number;
}

const assertionHeader = 'cf-access-jwt-assertion';
const emailPattern = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;
const alphabet = /^[A-Za-z0-9_-]+$/;

function decode(value: string) {
  if (!alphabet.test(value)) throw new Error('Invalid JWT segment');
  const bytes = Buffer.from(value, 'base64url');
  if (bytes.toString('base64url') !== value) throw new Error('Non-canonical JWT segment');
  return bytes;
}

function readObject(value: string): Record<string, unknown> {
  const decoded: unknown = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(decode(value)),
  );
  if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded))
    throw new Error('Invalid JWT object');
  return decoded as Record<string, unknown>;
}

function timestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** Standalone Cloudflare Access assertion verification. It does not configure Access or fetch keys. */
export function createRemoteAccessVerifier({
  issuer,
  audience,
  accounts,
  lookupKey,
  clock = Date.now,
}: AccessVerification) {
  const allow = new Set(accounts.map((email) => email.toLowerCase()));
  if (
    !/^https:\/\/[a-z0-9][a-z0-9-]*\.cloudflareaccess\.com$/.test(issuer) ||
    !/^[a-f0-9]{64}$/.test(audience) ||
    allow.size === 0 ||
    ![...allow].every((email) => emailPattern.test(email))
  ) {
    throw new Error('Invalid remote Access configuration');
  }
  return async (request: Request): Promise<boolean> => {
    try {
      const token = request.headers.get(assertionHeader);
      if (!token || token.length > 8192) return false;
      const parts = token.split('.');
      const [encodedHeader, encodedClaims, encodedSignature] = parts;
      if (parts.length !== 3 || !encodedHeader || !encodedClaims || !encodedSignature) return false;
      const header = readObject(encodedHeader);
      if (
        header.alg !== 'RS256' ||
        typeof header.kid !== 'string' ||
        !/^[a-zA-Z0-9_-]{1,128}$/.test(header.kid) ||
        ['crit', 'jwk', 'jku', 'x5u', 'x5c', 'b64'].some((field) => field in header)
      )
        return false;
      const claims = readObject(encodedClaims);
      const { iss, aud, type, iat, nbf, exp, sub, email } = claims;
      if (
        iss !== issuer ||
        type !== 'app' ||
        !Array.isArray(aud) ||
        !aud.every((value) => typeof value === 'string') ||
        !aud.includes(audience) ||
        !timestamp(iat) ||
        !timestamp(exp) ||
        (nbf !== undefined && !timestamp(nbf)) ||
        exp <= iat ||
        typeof sub !== 'string' ||
        sub.length === 0 ||
        typeof email !== 'string' ||
        !allow.has(email.toLowerCase())
      )
        return false;
      const key = await lookupKey(header.kid);
      if (
        !key ||
        key.type !== 'public' ||
        key.asymmetricKeyType !== 'rsa' ||
        (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
      )
        return false;
      // Evaluate time after key lookup so a slow lookup cannot revive an expired assertion.
      const now = Math.floor(clock() / 1000);
      if (!timestamp(now) || exp <= now || iat > now || (nbf !== undefined && nbf > now))
        return false;
      return verify(
        'RSA-SHA256',
        Buffer.from(encodedHeader + '.' + encodedClaims),
        {
          key,
          padding: constants.RSA_PKCS1_PADDING,
        },
        decode(encodedSignature),
      );
    } catch {
      return false;
    }
  };
}
