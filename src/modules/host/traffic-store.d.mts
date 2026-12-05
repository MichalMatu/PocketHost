export const TRAFFIC_FILE_LIMIT: number;
export const TRAFFIC_PROJECT_LIMIT: number;
export const TRAFFIC_FLUSH_MS: number;
export function discardTraffic(root: string, projectId: string): boolean;
export function trafficProcessIdentity(): TrafficSession;
export type TrafficRange = '24h' | '7d';
export type TrafficLatency = { samples: number; meanMs: number | null; maxMs: number | null };
export type TrafficSummary = {
  range: TrafficRange;
  from: number;
  observedAt: number;
  startedAt: number;
  lastAt: number;
  requests: number;
  bytes: number;
  rps: number;
  statuses: [number, number][];
  topPaths: [string, number][];
  otherPaths: number;
  latency: TrafficLatency;
  history: { at: number; requests: number; bytes: number; latency: TrafficLatency }[];
};
export type TrafficSession = { pid: number; startTicks: string };
export type TrafficRead =
  | { state: 'missing' | 'unavailable' }
  | { state: 'available'; session: TrafficSession; persistedAt: number; summary: TrafficSummary };
export function readTraffic(
  root: string,
  projectId: string,
  range?: TrafficRange,
  now?: number,
): TrafficRead;

export function createTrafficRecorder(
  root: string,
  projectId: string,
  options?: { identity?: TrafficSession; clock?: () => number; flushMs?: number },
): {
  record(observation: {
    at: number;
    status: number;
    bytes: number;
    path: string;
    durationUs?: number;
  }): boolean;
  flush(): Promise<boolean>;
  close(): Promise<boolean>;
} | null;
