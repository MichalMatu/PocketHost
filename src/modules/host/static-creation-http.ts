import type { IncomingMessage } from 'node:http';

export async function readOwnedStaticBody(request: IncomingMessage, maximum: number): Promise<Buffer> {
  const claimed = request.headers["content-length"]
  if (claimed && (!/^\d+$/.test(claimed) || Number(claimed) > maximum)) {
    throw new RangeError("Upload too large")
  }
  if (request.headers["content-encoding"]) throw new RangeError("Compressed transport denied")
  request.setTimeout(20000, () => request.destroy())
  let length = 0
  const chunks: Buffer[] = []
  for await (const chunk of request) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    length += bytes.length
    if (length > maximum) throw new RangeError("Upload too large")
    chunks.push(bytes)
  }
  return Buffer.concat(chunks)
}

export async function readStaticCreationName(request: IncomingMessage): Promise<string> {
  const data = await readOwnedStaticBody(request, 1024)
  const parsed: unknown = JSON.parse(data.toString('utf8'))
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
      Object.keys(parsed).length !== 1 ||
      typeof (parsed as { name?: unknown }).name !== 'string')
    throw new RangeError('Invalid site name')
  return (parsed as { name: string }).name
}
