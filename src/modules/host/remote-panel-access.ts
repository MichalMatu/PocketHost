import type { IncomingMessage } from 'node:http';
import type { PanelAuth } from './panel-auth.ts';
import { createRemotePanelAuthBoundary } from './panel-auth-http.ts';
import { createRemoteAccessKeyLoader } from './remote-access-keys.ts';
import { createRemoteAccessVerifier } from './remote-access-verifier.ts';

type RemotePanelAccessOptions = {
  origin: string;
  issuer: string;
  audience: string;
  accounts: readonly string[];
  requestKeys?: typeof fetch;
  clock?: () => number;
  policyCurrent?: () => Promise<boolean>;
};

/** Construct once for the dedicated ingress, not an ordinary site or LAN gateway. */
export function createRemotePanelAccessHandlers(
  auth: PanelAuth,
  options: RemotePanelAccessOptions,
) {
  const { origin, issuer, audience, accounts, requestKeys, clock } = options;
  const lookupKey = createRemoteAccessKeyLoader({
    issuer,
    ...(requestKeys ? { request: requestKeys } : {}),
    ...(clock ? { clock } : {}),
  });
  const verify = createRemoteAccessVerifier({
    issuer,
    audience,
    accounts,
    lookupKey,
    ...(clock ? { clock } : {}),
  });
  const verifyRequest = async (request: IncomingMessage) => {
    if (
      request.headers.host !== new URL(origin).host ||
      !['127.0.0.1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress ?? '')
    )
      return false;
    // Forward only one Access assertion, never browser cookies or arbitrary headers.
    const header = 'cf-access-jwt-assertion';
    const assertions = request.headersDistinct[header];
    const value = assertions?.[0];
    if (
      request.headersDistinct.host?.length !== 1 ||
      assertions?.length !== 1 ||
      !value ||
      value.length > 8192 ||
      !/^[A-Za-z0-9_.-]+$/.test(value)
    )
      return false;
    if (!(await verify(new Request(origin, { headers: { [header]: value } })))) return false;
    try {
      return options.policyCurrent ? await options.policyCurrent() : true;
    } catch {
      return false;
    }
  };
  return {
    api: createRemotePanelAuthBoundary(auth, { origin, verifiedIngress: verifyRequest }),
    verifyRequest,
  };
}

export function createRemotePanelAccessAdapter(auth: PanelAuth, options: RemotePanelAccessOptions) {
  return createRemotePanelAccessHandlers(auth, options).api;
}
