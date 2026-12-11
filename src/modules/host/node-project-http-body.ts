import type { IncomingMessage } from 'node:http';

export async function readNodeProjectJson(
  request: IncomingMessage,
  limit: number,
): Promise<unknown> {
  if (request.headers['content-encoding']) throw new RangeError('Compressed payload refused');
  const claimed = request.headers['content-length'];
  if (claimed && (!/^\d+$/.test(claimed) || Number(claimed) > limit))
    throw new RangeError('Payload too large');
  request.setTimeout(20000, () => request.destroy());
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    for await (const chunk of request) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += bytes.length;
      if (total > limit) throw new RangeError('Payload too large');
      chunks.push(bytes);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } finally {
    // Request-body inactivity is limited to 20s, but the same TCP socket
    // must survive a separately approved, bounded npm/build operation.
    request.setTimeout(0);
  }
}
