import type { IncomingMessage, Server } from 'node:http';

type Target = { projectId: string; port: number };
type ResolvedTarget = Target | null | Promise<Target | null>;
type ResolveOwned = (projectId: string) => ResolvedTarget;
type Observation = { at: number; status: number; bytes: number; path: string; durationUs: number };
type OriginOptions = {
  resolveTarget: () => ResolvedTarget;
  allowRequest?: (request: IncomingMessage) => number;
  publicHostname?: string;
};

export function createNodeApplicationOrigin(options: OriginOptions): Server;
export function createPythonApplicationOrigin(
  options: OriginOptions & {
    resolveRecorder?: (target: Target) => ((observation: Observation) => boolean) | undefined;
  },
): Server;
export function startPublicNodeOrigin(options: {
  projectId: string;
  resolveOwnedNode: ResolveOwned;
}): Promise<Server>;
export function startPublicPythonOrigin(options: {
  projectId: string;
  resolveOwnedPython: ResolveOwned;
}): Promise<Server>;
