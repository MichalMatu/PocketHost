import { statfsSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { NODE_ARTIFACT_BUDGET } from './node-project-host.ts';
import {
  withSourceArtifactScratch,
  withFramedSourceArtifact,
  type VerifiedSourceArtifact,
} from './hosting-source-artifact.ts';

export interface NodeGitHubArtifactStage {
  repository: string;
  commit: string;
  directory: string;
  inventoryDigest: string;
  expectedCandidate: string | null;
  expectedRevision: number;
}

export function parseNodeGitHubArtifactStage(input: unknown): NodeGitHubArtifactStage {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new RangeError('Invalid Node artifact stage request');
  const body = input as Record<string, unknown>;
  if (
    Object.keys(body).sort().join(',') !==
      'commit,directory,expectedCandidate,expectedRevision,inventoryDigest,repository' ||
    typeof body.repository !== 'string' ||
    body.repository.length > 150 ||
    typeof body.commit !== 'string' ||
    !/^[a-f0-9]{40}$/.test(body.commit) ||
    typeof body.directory !== 'string' ||
    body.directory.length > 512 ||
    typeof body.inventoryDigest !== 'string' ||
    !/^[a-f0-9]{64}$/.test(body.inventoryDigest) ||
    (body.expectedCandidate !== null &&
      (typeof body.expectedCandidate !== 'string' ||
        !/^r-[a-f0-9]{32}$/.test(body.expectedCandidate))) ||
    !Number.isSafeInteger(body.expectedRevision) ||
    (body.expectedRevision as number) < 0 ||
    (body.expectedRevision as number) > 30
  )
    throw new RangeError('Invalid Node artifact source revision');
  return {
    repository: body.repository,
    commit: body.commit,
    directory: body.directory,
    inventoryDigest: body.inventoryDigest,
    expectedCandidate: body.expectedCandidate as string | null,
    expectedRevision: body.expectedRevision as number,
  };
}

/** Host-created scratch only; the artifact materializer owns all nested payload cleanup. */
export async function stageNodeGithubArtifact<T>(
  input: unknown,
  stage: (root: string, selection: NodeGitHubArtifactStage) => Promise<T>,
): Promise<T> {
  const selection = parseNodeGitHubArtifactStage(input);
  return withSourceArtifactScratch('node', (root) => stage(root, selection));
}

export const LOCAL_NODE_ARTIFACT_MEDIA = 'application/vnd.pockethost.source-artifact.v1';

interface LocalArtifactRevision {
  expectedCandidate: string | null;
  expectedRevision: number;
}

/** Same owner-protected stage operation; receives a bounded raw request, not JSON file maps. */
export async function stageNodeLocalArtifact<T>(
  request: IncomingMessage,
  stage: (artifact: VerifiedSourceArtifact, selection: LocalArtifactRevision) => T | Promise<T>,
): Promise<T> {
  const claimed = request.headers['content-length'];
  const candidate = request.headers['x-pockethost-source-candidate'];
  const revision = request.headers['x-pockethost-source-revision'];
  if (
    request.headers['content-type'] !== LOCAL_NODE_ARTIFACT_MEDIA ||
    request.headers['content-encoding'] !== undefined ||
    request.headers['transfer-encoding'] !== undefined ||
    typeof claimed !== 'string' ||
    !/^[1-9][0-9]{0,8}$/.test(claimed) ||
    Number(claimed) < 5 ||
    Number(claimed) > 4 + 64 * 1024 + NODE_ARTIFACT_BUDGET.maxTotalBytes ||
    typeof candidate !== 'string' ||
    (candidate !== 'none' && !/^r-[a-f0-9]{32}$/.test(candidate)) ||
    typeof revision !== 'string' ||
    !/^(?:0|[1-9][0-9]?)$/.test(revision) ||
    Number(revision) > 30
  )
    throw new RangeError('Invalid local Node artifact transport or revision');
  const selection = {
    expectedCandidate: candidate === 'none' ? null : candidate,
    expectedRevision: Number(revision),
  };
  request.setTimeout(20000, () => request.destroy());
  try {
    return await withSourceArtifactScratch('node', async (root) => {
      const disk = statfsSync(root);
      if (disk.bavail * disk.bsize < Number(claimed) + 64 * 1024 * 1024)
        throw new RangeError('Node artifact staging disk headroom unavailable');
      return withFramedSourceArtifact(
        root,
        NODE_ARTIFACT_BUDGET,
        request,
        Number(claimed),
        (artifact) => {
          request.setTimeout(0);
          return stage(artifact, selection);
        },
      );
    });
  } finally {
    request.setTimeout(0);
  }
}
