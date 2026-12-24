import { randomUUID } from 'node:crypto';
import { CloudflareAccountHost } from './cloudflare-account.ts';
import {
  type CloudflareNamedApi,
  type NamedIngress,
  type NamedDnsRecord,
  NAMED_ORIGIN_SERVICE,
  publicationHostname,
} from './cloudflare-named-api.ts';
import {
  NAMED_LIMIT,
  NamedPublicationStore,
  projectIdentity,
  type NamedKind,
  type NamedPublication,
  type NamedState,
} from './named-publication-store.ts';
import { createMutationQueue } from './mutation-queue.ts';

export type NamedConnectorState = 'running' | 'stopped' | 'unknown';
export interface NamedConnector {
  ensure(tunnelId: string, token: () => Promise<string>): Promise<void>;
  status(tunnelId: string): NamedConnectorState;
}
export interface NamedOriginAdmission {
  ready(kind: NamedKind, siteId: string): Promise<boolean>;
  quickActive(kind: NamedKind, siteId: string): Promise<boolean>;
  ensureDispatcher(): Promise<void>;
}
export type NamedPublicationStatus = NamedPublication & {
  url: string;
  application: 'ready' | 'unavailable' | 'unverified';
  connector: NamedConnectorState;
  https: 'unverified' | 'reachable' | 'unconfirmed';
};

function remoteRoutes(config: Record<string, unknown>, state: NamedState): NamedIngress[] {
  const warp = config['warp-routing'] ?? config.warp_routing;
  if (warp && (typeof warp !== 'object' || (warp as Record<string, unknown>).enabled !== false))
    throw Error('named-ingress-foreign-route');
  if (
    config.originRequest &&
    (typeof config.originRequest !== 'object' || Object.keys(config.originRequest).length > 0)
  )
    throw Error('named-ingress-foreign-route');
  const ingress = config.ingress ?? [];
  if (!Array.isArray(ingress)) throw Error('named-ingress-unverified');
  const routes: NamedIngress[] = [];
  const names = new Set(state.publications.map((item) => item.hostname));
  for (const [index, raw] of ingress.entries()) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
      throw Error('named-ingress-unverified');
    const rule = raw as Record<string, unknown>;
    if (rule.service === 'http_status:404' && !rule.hostname && !rule.path) {
      if (index !== ingress.length - 1) throw Error('named-ingress-unverified');
      continue;
    }
    if (
      typeof rule.hostname !== 'string' ||
      !names.has(rule.hostname) ||
      rule.service !== NAMED_ORIGIN_SERVICE ||
      rule.path ||
      (rule.originRequest &&
        (typeof rule.originRequest !== 'object' || Object.keys(rule.originRequest).length > 0)) ||
      routes.some((item) => item.hostname === rule.hostname)
    )
      throw Error('named-ingress-foreign-route');
    routes.push({ hostname: rule.hostname, service: NAMED_ORIGIN_SERVICE });
  }
  return routes;
}

/** One serialized writer for account, tunnel ingress and all runtime kinds.
 * Local intent precedes each remote mutation; GET never repairs or writes. */
export class NamedPublicationHost {
  private readonly serial = createMutationQueue();
  private readonly https = new Map<string, 'reachable' | 'unconfirmed'>();
  private readonly account: Pick<CloudflareAccountHost, 'status' | 'namedApi'>;
  readonly store: NamedPublicationStore;
  private readonly connector: NamedConnector;
  private readonly origins: NamedOriginAdmission;
  private readonly probe: (hostname: string) => Promise<boolean>;

  constructor(
    account: Pick<CloudflareAccountHost, 'status' | 'namedApi'>,
    store: NamedPublicationStore,
    connector: NamedConnector,
    origins: NamedOriginAdmission,
    probe: (hostname: string) => Promise<boolean> = async (hostname) => {
      try {
        const response = await fetch('https://' + hostname + '/', {
          method: 'HEAD',
          redirect: 'manual',
          signal: AbortSignal.timeout(6000),
        });
        await response.body?.cancel();
        return response.status >= 200 && response.status < 400 && response.headers.has('cf-ray');
      } catch {
        return false;
      }
    },
  ) {
    this.account = account;
    this.store = store;
    this.connector = connector;
    this.origins = origins;
    this.probe = probe;
  }

  restoreOrigin(): Promise<void> {
    return this.origins.ensureDispatcher();
  }

  async zones() {
    const account = this.account.status().account;
    if (!account) return [];
    return this.account.namedApi(account.id).zones();
  }

  tunnelStatus() {
    const state = this.store.read();
    return state?.tunnel.id
      ? {
          id: state.tunnel.id,
          name: state.tunnel.name,
          connector: this.connector.status(state.tunnel.id),
        }
      : null;
  }

  async statuses(kind?: NamedKind): Promise<NamedPublicationStatus[]> {
    const state = this.store.read();
    if (!state) return [];
    const connector = state.tunnel.id ? this.connector.status(state.tunnel.id) : 'unknown';
    return Promise.all(
      state.publications
        .filter((item) => !kind || item.kind === kind)
        .map(async (item) => {
          const { priorDns, ...publicItem } = item;
          void priorDns;
          return {
            ...publicItem,
            url: 'https://' + item.hostname,
            connector,
            application: await this.origins.ready(item.kind, item.siteId).then(
              (ready) => (ready ? ('ready' as const) : ('unavailable' as const)),
              () => 'unverified' as const,
            ),
            https: this.https.get(item.id) ?? 'unverified',
          };
        }),
    );
  }

  private async tunnel(state: NamedState, api: CloudflareNamedApi): Promise<string> {
    if (state.tunnel.id) {
      await api.readTunnel(state.tunnel.id, state.tunnel.name);
    } else {
      const existing = await api.findTunnel(state.tunnel.name);
      const created = existing ?? (await api.createTunnel(state.tunnel.name));
      state.tunnel.id = created.id;
      this.store.write(state);
    }
    return state.tunnel.id;
  }

  private async changeRoute(
    api: CloudflareNamedApi,
    state: NamedState,
    item: NamedPublication,
    add: boolean,
  ): Promise<void> {
    if (!state.tunnel.id) throw Error('named-tunnel-unverified');
    const config = await api.configuration(state.tunnel.id);
    const routes = remoteRoutes(config, state);
    const found = routes.some((route) => route.hostname === item.hostname);
    if (found === add) return;
    const next = routes.filter((route) => route.hostname !== item.hostname);
    if (add) next.push({ hostname: item.hostname, service: NAMED_ORIGIN_SERVICE });
    await api.setIngress(state.tunnel.id, config, next);
    const verified = remoteRoutes(await api.configuration(state.tunnel.id), state);
    if (
      verified.length !== next.length ||
      next.some((route) => !verified.some((current) => current.hostname === route.hostname))
    )
      throw Error('named-ingress-write-unverified');
  }

  private async retire(state: NamedState, item: NamedPublication, api: CloudflareNamedApi) {
    if (item.priorDns) throw Error('named-publication-reconciliation-required');
    item.desired = 'stopped';
    item.phase = 'removing';
    this.https.delete(item.id);
    this.store.write(state);
    try {
      if (state.tunnel.id) {
        await api.readTunnel(state.tunnel.id, state.tunnel.name);
        // Reconcile unknown create responses by exact name/target/marker before deletion.
        const observed = await api.ownedDns(item.zoneId, item.hostname, state.tunnel.id, item.id);
        const record = item.dnsRecordId ?? observed?.id;
        if (record) {
          if (observed && record !== observed.id) throw Error('named-dns-identity-changed');
          await api.removeDns(item.zoneId, item.hostname, record, state.tunnel.id, item.id);
        }
        if (await api.ownedDns(item.zoneId, item.hostname, state.tunnel.id, item.id))
          throw Error('named-dns-removal-unverified');
        await this.changeRoute(api, state, item, false);
      }
      state.publications = state.publications.filter((current) => current.id !== item.id);
      this.store.write(state);
    } catch (error) {
      item.phase = 'unknown';
      this.store.write(state);
      throw error;
    }
  }

  publish(
    kind: NamedKind,
    siteId: string,
    zoneId: string,
    subdomain: string,
    reviewedExisting?: NamedDnsRecord,
  ) {
    return this.serial(async () => {
      if (!projectIdentity(kind, siteId)) throw Error('invalid-publication-project');
      if (!(await this.origins.ready(kind, siteId))) throw Error('named-application-unavailable');
      if (await this.origins.quickActive(kind, siteId)) throw Error('active-quick-publication');
      const account = this.account.status().account;
      if (!account) throw Error('cloudflare-account-unavailable');
      const api = this.account.namedApi(account.id);
      const zone = (await api.zones()).find((candidate) => candidate.id === zoneId);
      if (!zone) throw Error('cloudflare-zone-mismatch');
      const hostname = publicationHostname(zone.name, subdomain);
      const state = this.store.read() ?? {
        version: 1 as const,
        accountId: account.id,
        tunnel: { name: 'pockethost-a8-' + randomUUID(), id: null },
        publications: [],
      };
      if (state.accountId !== account.id) throw Error('named-account-changed');
      if (state.publications.some((item) => item.siteId === siteId || item.hostname === hostname))
        throw Error('named-publication-conflict');
      if (state.publications.length >= NAMED_LIMIT) throw Error('named-publication-limit');
      const records = await api.records(zoneId, hostname);
      if (reviewedExisting) {
        if (!state.tunnel.id) throw Error('named-tunnel-unverified');
        await api.reviewExistingDns(zoneId, hostname, reviewedExisting, state.tunnel.id);
      } else if (records.some((record) => ['A', 'AAAA', 'CNAME', 'NS'].includes(record.type)))
        throw Error('cloudflare-hostname-conflict');
      const item: NamedPublication = {
        id: randomUUID(),
        kind,
        siteId,
        mode: 'named',
        hostname,
        zoneId,
        dnsRecordId: null,
        ...(reviewedExisting ? { priorDns: structuredClone(reviewedExisting) } : {}),
        desired: 'published',
        phase: 'preparing',
      };
      state.publications.push(item);
      this.store.write(state);
      try {
        // Dispatcher is admitted before creating an external route.
        await this.origins.ensureDispatcher();
        const tunnelId = await this.tunnel(state, api);
        await this.connector.ensure(tunnelId, () =>
          api.connectorToken(tunnelId, state.tunnel.name),
        );
        if (!(await this.origins.ready(kind, siteId))) throw Error('named-application-unavailable');
        await this.changeRoute(api, state, item, true);
        const record = reviewedExisting
          ? await api.transferExistingDns(zoneId, hostname, reviewedExisting, tunnelId, item.id)
          : await api.createDns(zoneId, hostname, tunnelId, item.id);
        item.dnsRecordId = record.id;
        this.store.write(state);
        item.phase = 'published';
        delete item.priorDns;
        this.store.write(state);
      } catch (error) {
        try {
          if (!reviewedExisting) await this.retire(state, item, api);
          else {
            // Re-read durable intent. If publication became visible, do not roll back a potential writer.
            const current = this.store.read();
            const pending = current?.publications.find((entry) => entry.id === item.id);
            if (!current?.tunnel.id || !pending?.priorDns || pending.phase !== 'preparing')
              throw Error('named-publication-reconciliation-required');
            try {
              await api.restoreExistingDns(
                zoneId,
                hostname,
                pending.priorDns,
                current.tunnel.id,
                pending.id,
              );
              await this.changeRoute(api, current, pending, false);
              current.publications = current.publications.filter(
                (entry) => entry.id !== pending.id,
              );
              this.store.write(current);
            } catch (rollbackError) {
              pending.phase = 'unknown';
              this.store.write(current);
              throw rollbackError;
            }
          }
        } catch {
          throw Error('named-publication-reconciliation-required');
        }
        throw error;
      }
      this.https.set(item.id, (await this.probe(hostname)) ? 'reachable' : 'unconfirmed');
      return (await this.statuses(kind)).find((current) => current.id === item.id)!;
    });
  }

  unpublish(kind: NamedKind, siteId: string) {
    return this.serial(async () => {
      if (!projectIdentity(kind, siteId)) throw Error('invalid-publication-project');
      const state = this.store.read();
      const item = state?.publications.find(
        (current) => current.kind === kind && current.siteId === siteId,
      );
      if (!state || !item) return;
      await this.retire(state, item, this.account.namedApi(state.accountId));
    });
  }
}
