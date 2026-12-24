import { HOSTING_INSTALLED_LIMIT } from '../../shared/hosting-capacity.ts';
import type { CloudflareTunnelDiagnosticHost } from './cloudflare-tunnel-diagnostics.ts';
import type { NodeProjectBackupHost } from './node-project-backup-host.ts';
import type { NodeProjectHost } from './node-project-host.ts';
import type { NodeRunitHost } from './node-runit-host.ts';
import type { ResticWorkspaceAdmin } from './termux-restic-admin.ts';
import type { TermuxTerminal } from './termux-terminal.ts';
import { readTermuxCapabilityPackages } from './termux-tool-inventory.ts';

export type IntegrationReadiness =
  | 'unknown'
  | 'not-applicable'
  | 'not-configured'
  | 'stopped'
  | 'running'
  | 'configured'
  | 'healthy'
  | 'not-ready'
  | 'mixed';

type CatalogSources = {
  nodeProjectsForRunit: Pick<NodeProjectHost, 'list'>;
  nodeRuntimeForRunit: Pick<NodeRunitHost, 'health'>;
  cloudflare: Pick<CloudflareTunnelDiagnosticHost, 'inspect'>;
  restic: Pick<ResticWorkspaceAdmin, 'inspectConfiguration'>;
  nodeBackup: Pick<NodeProjectBackupHost, 'inspectConfiguration'>;
  terminal: Pick<TermuxTerminal, 'status'>;
};

async function observe(probe: () => IntegrationReadiness | Promise<IntegrationReadiness>) {
  try {
    return await probe();
  } catch {
    return 'unknown' as const;
  }
}

/** Bounded owned project catalog; staged/unprovisioned projects are not running services. */
async function nodeReadiness(sources: CatalogSources): Promise<IntegrationReadiness> {
  const projects = sources.nodeProjectsForRunit.list();
  if (projects.length > HOSTING_INSTALLED_LIMIT) return 'unknown';
  const deadline = performance.now() + 4000;
  const results: IntegrationReadiness[] = [];
  for (const { id } of projects) {
    if (performance.now() >= deadline) return 'unknown';
    const result = await observe(async () => {
      const health = await sources.nodeRuntimeForRunit.health(id, deadline);
      if (health.state === 'not-provisioned') return 'not-configured';
      if (health.state === 'stopped') return 'stopped';
      if (health.state !== 'running' || health.ready === null) return 'unknown';
      return health.ready ? 'healthy' : 'not-ready';
    });
    if (result === 'not-ready') return result;
    if (performance.now() >= deadline) return 'unknown';
    results.push(result);
  }
  if (results.includes('unknown')) return 'unknown';
  if (results.includes('healthy')) return results.includes('stopped') ? 'mixed' : 'healthy';
  return results.includes('stopped') ? 'stopped' : 'not-configured';
}

/** Read-only projection of existing adapters. No lifecycle calls, polling or new service probes. */
export async function readTermuxIntegrationCatalog(
  sources: CatalogSources,
  readPackages: typeof readTermuxCapabilityPackages = readTermuxCapabilityPackages,
  nodeEnabled = process.env.POCKETHOST_ENABLE_OWNED_SITE_DEV === '1' &&
    process.env.POCKETHOST_ENABLE_NODE_HOSTING_DEV === '1',
) {
  const [inventory, cloudflared, restic, nodeBackup, ttyd, nodejs] = await Promise.all([
    readPackages(),
    observe(() => {
      const tunnel = sources.cloudflare.inspect();
      if (tunnel.runit.state === 'stopped') return 'stopped';
      return tunnel.runit.state === 'running' && tunnel.process && !tunnel.runit.error
        ? 'running'
        : 'unknown';
    }),
    observe(() => sources.restic.inspectConfiguration()),
    observe(() => sources.nodeBackup.inspectConfiguration()),
    observe(() => (sources.terminal.status().running ? 'running' : 'stopped')),
    observe(() => (nodeEnabled ? nodeReadiness(sources) : 'unknown')),
  ]);
  const backupReadiness =
    restic === 'configured' || nodeBackup === 'configured'
      ? 'configured'
      : restic === 'not-configured' && nodeBackup === 'not-configured'
        ? 'not-configured'
        : 'unknown';
  const readiness: Record<string, IntegrationReadiness> = {
    nodejs,
    cloudflared,
    restic: backupReadiness,
    ttyd,
    'proot-distro': 'not-applicable',
  };
  return {
    ...inventory,
    evidence: 'file-presence-dpkg-and-readiness' as const,
    capabilities: inventory.capabilities.map((item) => ({
      ...item,
      readiness: readiness[item.id] ?? 'unknown',
    })),
  };
}
