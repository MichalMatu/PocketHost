type OwnedApplicationTarget = { projectId: string; port: number } | null;

export interface QuickTunnelStatus {
  siteId: string | null;
  state: 'stopped' | 'starting' | 'url-assigned' | 'stopping' | 'failed' | 'unknown';
  url: string | null;
  reason: string | null;
}

export interface QuickTunnelController {
  status(): QuickTunnelStatus;
  start(siteId: string): Promise<QuickTunnelStatus>;
  stop(siteId: string): Promise<QuickTunnelStatus>;
}

export class QuickTunnelSession implements QuickTunnelController {
  constructor(
    options?:
      | { kind?: 'site' }
      | {
          kind: 'node';
          resolveOwnedNode: (
            projectId: string,
          ) => OwnedApplicationTarget | Promise<OwnedApplicationTarget>;
        }
      | {
          kind: 'python';
          resolveOwnedPython: (
            projectId: string,
          ) => OwnedApplicationTarget | Promise<OwnedApplicationTarget>;
        },
  );
  status(): QuickTunnelStatus;
  start(siteId: string): Promise<QuickTunnelStatus>;
  stop(siteId: string): Promise<QuickTunnelStatus>;
}

export function quickTunnelUrl(line: unknown): string | null;

export interface QuickTunnelRegistryController {
  status(siteId?: string): QuickTunnelStatus | Promise<QuickTunnelStatus>;
  statuses(): QuickTunnelStatus[] | Promise<QuickTunnelStatus[]>;
  start(siteId: string): Promise<QuickTunnelStatus>;
  stop(siteId: string): Promise<QuickTunnelStatus>;
}

export class QuickTunnelRegistry implements QuickTunnelRegistryController {
  constructor(options?: {
    kind?: 'site' | 'node' | 'python';
    limit?: number;
    createSession?: () => QuickTunnelController;
  });
  status(siteId?: string): QuickTunnelStatus;
  statuses(): QuickTunnelStatus[];
  start(siteId: string): Promise<QuickTunnelStatus>;
  stop(siteId: string): Promise<QuickTunnelStatus>;
}

export class DetachedQuickTunnelRegistry implements QuickTunnelRegistryController {
  constructor(options?: { kind?: 'site' | 'node' | 'python'; container?: string });
  status(siteId?: string): Promise<QuickTunnelStatus>;
  statuses(): Promise<QuickTunnelStatus[]>;
  start(siteId: string): Promise<QuickTunnelStatus>;
  stop(siteId: string): Promise<QuickTunnelStatus>;
}
