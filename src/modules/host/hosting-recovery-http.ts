import type { IncomingMessage, ServerResponse } from 'node:http';
import type { recoverySettingsView } from '../../shared/hosting-recovery-record.ts';

type Options = {
  kind: 'site' | 'node' | 'python';
  intent: string;
  authorized: boolean;
  enabled: boolean;
  settings: (id: string, change?: unknown) => Promise<ReturnType<typeof recoverySettingsView> | null>;
};

/** Called only after the existing runtime HTTP boundary attests host, origin and peer. */
export async function serveRecoverySettings(
  request: IncomingMessage,
  response: ServerResponse,
  options: Options,
): Promise<boolean> {
  const match = /^\/(site|node|python)-([a-f0-9]{32})\/recovery-settings$/.exec(request.url ?? '');
  if (!match || match[1] !== options.kind) return false;
  const send = (status: number, body: unknown) => {
    response.statusCode = status;
    response.end(JSON.stringify(body));
    return true;
  };
  if (!options.authorized) return send(403, { error: 'owner-access-required' });
  if (request.method !== 'GET' && request.method !== 'POST')
    return send(405, { error: 'method-not-allowed' });
  const id = match[1] + '-' + match[2];
  try {
    if (request.method === 'GET')
      return send(200, {
        recovery: options.enabled ? await options.settings(id) : null,
      });
    if (!options.enabled) return send(409, { error: 'recovery-settings-unavailable' });
    if (
      !request.headers.origin ||
      request.headers['x-pockethost-intent'] !== options.intent
    )
      return send(403, { error: 'mutation-not-authorized' });
    if (
      request.headers['content-type']?.split(';')[0]?.trim() !== 'application/json' ||
      request.headers['content-encoding'] ||
      (request.headers['content-length'] &&
        (!/^\d+$/.test(request.headers['content-length']) ||
          Number(request.headers['content-length']) > 1024))
    )
      return send(400, { error: 'invalid-recovery-settings' });
    request.setTimeout(20000, () => request.destroy());
    const chunks: Buffer[] = [];
    let size = 0;
    try {
      for await (const chunk of request) {
        const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += bytes.length;
        if (size > 1024) throw new RangeError('Recovery settings too large');
        chunks.push(bytes);
      }
    } finally {
      request.setTimeout(0);
    }
    const input: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const recovery = await options.settings(id, input);
    return recovery === null
      ? send(409, { error: 'recovery-settings-unavailable' })
      : send(200, { recovery });
  } catch (error) {
    return error instanceof RangeError || error instanceof SyntaxError
      ? send(400, { error: 'invalid-recovery-settings' })
      : send(409, { error: 'recovery-settings-refused' });
  }
}
