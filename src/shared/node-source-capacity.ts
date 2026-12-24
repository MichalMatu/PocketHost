/** Limits for decoded source in the ordinary Node project intake and release path. */
export const NODE_ENTRY_SOURCE_BYTES = 128 * 1024;
export const NODE_EXTRA_SOURCE_BYTES = 128 * 1024;
export const NODE_EXTRA_SOURCE_TOTAL_BYTES = 192 * 1024;
export const NODE_ASSET_SOURCE_BYTES = 160 * 1024;
/** Decoded canonical staging envelope; the HTTP body retains its independent wire limit. */
export const NODE_SOURCE_ENVELOPE_BYTES = 1100 * 1024;

export function nodeSourceEnvelopeBytes(
  manifest: string,
  lock: string,
  entry: string,
  extras: Record<string, string>,
  assets: Record<string, string>,
): number {
  const encoder = new TextEncoder();
  return [manifest, lock, entry, JSON.stringify(extras), JSON.stringify(assets)].reduce(
    (total, item) => total + encoder.encode(item).byteLength,
    0,
  );
}

export const NODE_SOURCE_SIZE_REFUSAL = 'node-source-size-limit';

export class NodeSourceSizeError extends RangeError {
  constructor(message = 'Node project payload exceeds limit') {
    super(message);
  }
}
