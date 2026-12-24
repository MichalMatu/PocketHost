import type { IncomingMessage } from 'node:http';
import { AtomicReplacementDurabilityError } from './atomic-replacement.ts';
import type { NodeProjectHost } from './node-project-host.ts';
import {
  NODE_SOURCE_SIZE_REFUSAL,
  NodeSourceSizeError,
  nodeSourceEnvelopeBytes,
} from '../../shared/node-source-capacity.ts';

export async function readNodeProjectJson(
  request: IncomingMessage,
  limit: number,
): Promise<unknown> {
  if (request.headers['content-encoding']) throw new RangeError('Compressed payload refused');
  const claimed = request.headers['content-length'];
  if (claimed && !/^\d+$/.test(claimed)) throw new RangeError('Invalid payload length');
  if (claimed && Number(claimed) > limit) throw new NodeSourceSizeError('Payload too large');
  request.setTimeout(20000, () => request.destroy());
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    for await (const chunk of request) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += bytes.length;
      if (total > limit) throw new NodeSourceSizeError('Payload too large');
      chunks.push(bytes);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } finally {
    // Request-body inactivity is limited to 20s, but the same TCP socket
    // must survive a separately approved, bounded npm/build operation.
    request.setTimeout(0);
  }
}

export function assertStageSize(
  limit: number,
  manifest: string,
  lock: string,
  entry: string,
  extras: Record<string, string>,
  assets: Record<string, string>,
): void {
  if (nodeSourceEnvelopeBytes(manifest, lock, entry, extras, assets) > limit) {
    throw new NodeSourceSizeError();
  }
}

export function nodeProjectRefusal(error: unknown, stage: boolean, invalid: boolean): string {
  if (error instanceof AtomicReplacementDurabilityError)
    return 'node-project-durability-unverified';
  if (stage && error instanceof NodeSourceSizeError) return NODE_SOURCE_SIZE_REFUSAL;
  return invalid ? 'invalid-node-project-input' : 'node-project-operation-refused';
}

/** Existing HTTP staging contract, separated from route orchestration. */
export function stageNodeProject(host: NodeProjectHost, id: string, input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new RangeError('Invalid staged Node source');
  }
  const body = input as Record<string, unknown>;
  if (
    ![
      'expectedCandidate,expectedRevision,packageJson,packageLock,serverSource',
      'expectedCandidate,expectedRevision,extraFiles,packageJson,packageLock,serverSource',
      'assetFiles,expectedCandidate,expectedRevision,packageJson,packageLock,serverSource',
      'assetFiles,expectedCandidate,expectedRevision,extraFiles,packageJson,packageLock,serverSource',
    ].includes(Object.keys(body).sort().join(',')) ||
    (body.expectedCandidate !== null &&
      (typeof body.expectedCandidate !== 'string' ||
        !/^r-[a-f0-9]{32}$/.test(body.expectedCandidate))) ||
    !Number.isSafeInteger(body.expectedRevision) ||
    (body.expectedRevision as number) < 0 ||
    (body.expectedRevision as number) > 30
  ) {
    throw new RangeError('Invalid Node source revision');
  }
  return host.stage(
    id,
    {
      packageJson: body.packageJson,
      packageLock: body.packageLock,
      serverSource: body.serverSource,
      ...(body.extraFiles === undefined ? {} : { extraFiles: body.extraFiles }),
      ...(body.assetFiles === undefined ? {} : { assetFiles: body.assetFiles }),
    },
    body.expectedCandidate as string | null,
    body.expectedRevision as number,
  );
}
