import { ReviewedDnsTransfer } from './cloudflare-dns-transfer.ts';
type Entry = { id: string; name: string };
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
type ApiCall = (
  route: string,
  method: Method,
  query?: Record<string, string>,
  body?: unknown,
) => Promise<Record<string, unknown>>;

const ID = /^[a-f0-9]{32}$/i;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const NAME = /^pockethost-a8-[a-f0-9-]{36}$/;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const CATCH_ALL = 'http_status:404';
export const NAMED_ORIGIN_SOCKET =
  '/data/data/com.termux/files/pockethost-private/named-origin.sock';
export const NAMED_ORIGIN_SERVICE = 'unix:' + NAMED_ORIGIN_SOCKET;

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('invalid-cloudflare-response');
  return value as Record<string, unknown>;
}

function id(value: unknown, pattern: RegExp): string {
  if (typeof value !== 'string' || !pattern.test(value)) throw Error('invalid-cloudflare-identity');
  return value;
}

export function publicationHostname(zone: string, subdomain: string): string {
  if (subdomain && !LABEL.test(subdomain.toLowerCase()))
    throw Error('invalid-publication-subdomain');
  const name = subdomain ? subdomain.toLowerCase() + '.' + zone.toLowerCase() : zone.toLowerCase();
  if (name.length > 253 || !name.split('.').every((label) => LABEL.test(label)))
    throw Error('invalid-publication-hostname');
  return name;
}

export type NamedTunnel = Entry & { status: string };
export type NamedIngress = { hostname: string; service: string };
export type NamedDnsRecord = {
  id: string;
  name: string;
  type: string;
  content: string | null;
  comment: string | null;
  proxied: boolean;
};

function tunnel(value: unknown, expectedName: string): NamedTunnel {
  const raw = object(value);
  if (raw.name !== expectedName || raw.config_src !== 'cloudflare' || raw.deleted_at)
    throw Error('cloudflare-tunnel-identity-mismatch');
  return {
    id: id(raw.id, UUID),
    name: expectedName,
    status: typeof raw.status === 'string' ? raw.status : 'unknown',
  };
}

function dnsRecord(value: unknown, hostname: string): NamedDnsRecord {
  const raw = object(value);
  if (
    typeof raw.name !== 'string' ||
    raw.name.toLowerCase() !== hostname ||
    typeof raw.type !== 'string'
  )
    throw Error('invalid-cloudflare-dns-response');
  return {
    id: id(raw.id, ID),
    name: hostname,
    type: raw.type,
    content: typeof raw.content === 'string' ? raw.content : null,
    comment: typeof raw.comment === 'string' ? raw.comment : null,
    proxied: raw.proxied === true,
  };
}

function dnsMarker(publicationId: string): string {
  return 'PocketHost A8 publication ' + id(publicationId, UUID);
}

function ownsDns(record: NamedDnsRecord, tunnelId: string, publicationId: string): boolean {
  return (
    record.type === 'CNAME' &&
    record.content === id(tunnelId, UUID) + '.cfargotunnel.com' &&
    record.comment === dnsMarker(publicationId) &&
    record.proxied
  );
}

/** Backend-only Named Tunnel operations. The selected account's existing
 * credential and bounded transport are supplied by CloudflareAccountHost. */
export class CloudflareNamedApi {
  private readonly accountId: string;
  private readonly call: ApiCall;
  readonly zones: () => Promise<Entry[]>;

  constructor(accountId: string, call: ApiCall, zones: () => Promise<Entry[]>) {
    id(accountId, ID);
    this.accountId = accountId;
    this.call = call;
    this.zones = zones;
  }

  private tunnelPath(tunnelId?: string): string {
    return (
      '/accounts/' + this.accountId + '/cfd_tunnel' + (tunnelId ? '/' + id(tunnelId, UUID) : '')
    );
  }

  async createTunnel(name: string): Promise<NamedTunnel> {
    if (!NAME.test(name)) throw Error('invalid-pocket-host-tunnel-name');
    const raw = await this.call(this.tunnelPath(), 'POST', {}, { name, config_src: 'cloudflare' });
    return tunnel(raw.result, name);
  }

  async findTunnel(name: string): Promise<NamedTunnel | null> {
    if (!NAME.test(name)) throw Error('invalid-pocket-host-tunnel-name');
    const raw = await this.call(this.tunnelPath(), 'GET', {
      name,
      is_deleted: 'false',
      per_page: '50',
    });
    if (!Array.isArray(raw.result) || raw.result.length > 1)
      throw Error('cloudflare-tunnel-identity-ambiguous');
    return raw.result.length ? tunnel(raw.result[0], name) : null;
  }

  async readTunnel(tunnelId: string, name: string): Promise<NamedTunnel> {
    if (!NAME.test(name)) throw Error('invalid-pocket-host-tunnel-name');
    const found = tunnel((await this.call(this.tunnelPath(tunnelId), 'GET')).result, name);
    if (found.id !== tunnelId) throw Error('cloudflare-tunnel-identity-mismatch');
    return found;
  }

  async connectorToken(tunnelId: string, name: string): Promise<string> {
    await this.readTunnel(tunnelId, name);
    const token = (await this.call(this.tunnelPath(tunnelId) + '/token', 'GET')).result;
    if (typeof token !== 'string' || !/^[A-Za-z0-9+/_=-]{20,4096}$/.test(token))
      throw Error('invalid-cloudflare-connector-token');
    return token;
  }

  async configuration(tunnelId: string): Promise<Record<string, unknown>> {
    const raw = object(
      (await this.call(this.tunnelPath(tunnelId) + '/configurations', 'GET')).result,
    );
    if (raw.tunnel_id !== tunnelId) throw Error('cloudflare-tunnel-identity-mismatch');
    return object(raw.config ?? {});
  }

  /** Whole-config PUT: caller must serialize changes and preserve existing config.
   * Only the dedicated, positively identified tunnel is admitted by the caller. */
  async setIngress(
    tunnelId: string,
    config: Record<string, unknown>,
    routes: NamedIngress[],
  ): Promise<void> {
    const names = new Set<string>();
    for (const route of routes) {
      if (
        publicationHostname(route.hostname, '') !== route.hostname ||
        names.has(route.hostname) ||
        route.service !== NAMED_ORIGIN_SERVICE
      )
        throw Error('invalid-cloudflare-ingress');
      names.add(route.hostname);
    }
    await this.call(
      this.tunnelPath(tunnelId) + '/configurations',
      'PUT',
      {},
      {
        config: { ...config, ingress: [...routes, { service: CATCH_ALL }] },
      },
    );
  }

  private dnsPath(zoneId: string): string {
    return '/zones/' + id(zoneId, ID) + '/dns_records';
  }

  async records(zoneId: string, hostname: string): Promise<NamedDnsRecord[]> {
    if (publicationHostname(hostname, '') !== hostname) throw Error('invalid-publication-hostname');
    const results: NamedDnsRecord[] = [];
    for (let page = 1; page <= 8; page++) {
      const raw = await this.call(this.dnsPath(zoneId), 'GET', {
        'name.exact': hostname,
        page: String(page),
        per_page: '50',
      });
      if (!Array.isArray(raw.result) || raw.result.length > 50)
        throw Error('invalid-cloudflare-dns-response');
      for (const value of raw.result) {
        const item = dnsRecord(value, hostname);
        if (results.some((existing) => existing.id === item.id))
          throw Error('invalid-cloudflare-dns-response');
        results.push(item);
      }
      const total = raw.result_info ? object(raw.result_info).total_pages : undefined;
      if (typeof total === 'number' && Number.isInteger(total) && total >= 0) {
        if (page >= total) return results;
      } else if (raw.result.length < 50) return results;
    }
    throw Error('cloudflare-inventory-limit');
  }

  async createDns(
    zoneId: string,
    hostname: string,
    tunnelId: string,
    publicationId: string,
  ): Promise<NamedDnsRecord> {
    const zone = (await this.zones()).find((item) => item.id === zoneId);
    if (!zone || (hostname !== zone.name && !hostname.endsWith('.' + zone.name)))
      throw Error('cloudflare-zone-mismatch');
    const content = id(tunnelId, UUID) + '.cfargotunnel.com';
    const comment = dnsMarker(publicationId);
    const existing = await this.records(zoneId, hostname);
    if (existing.some((item) => ['A', 'AAAA', 'CNAME', 'NS'].includes(item.type)))
      throw Error('cloudflare-hostname-conflict');
    const raw = await this.call(
      this.dnsPath(zoneId),
      'POST',
      {},
      {
        type: 'CNAME',
        name: hostname,
        content,
        comment,
        proxied: true,
        ttl: 1,
      },
    );
    const created = dnsRecord(raw.result, hostname);
    if (!ownsDns(created, tunnelId, publicationId)) throw Error('cloudflare-dns-identity-mismatch');
    return created;
  }

  private dnsTransfer() {
    return new ReviewedDnsTransfer({
      zones: this.zones,
      records: (zoneId, hostname) => this.records(zoneId, hostname),
      patch: (zoneId, recordId, body) =>
        this.call(this.dnsPath(zoneId) + '/' + id(recordId, ID), 'PATCH', {}, body),
      owns: ownsDns,
      marker: dnsMarker,
    });
  }

  reviewExistingDns(zoneId: string, hostname: string, expected: NamedDnsRecord, tunnelId: string) {
    return this.dnsTransfer().reviewExistingDns(zoneId, hostname, expected, tunnelId);
  }

  transferExistingDns(
    zoneId: string,
    hostname: string,
    expected: NamedDnsRecord,
    tunnelId: string,
    publicationId: string,
  ) {
    return this.dnsTransfer().transferExistingDns(
      zoneId,
      hostname,
      expected,
      tunnelId,
      publicationId,
    );
  }

  restoreExistingDns(
    zoneId: string,
    hostname: string,
    expected: NamedDnsRecord,
    tunnelId: string,
    publicationId: string,
  ) {
    return this.dnsTransfer().restoreExistingDns(
      zoneId,
      hostname,
      expected,
      tunnelId,
      publicationId,
    );
  }

  async ownedDns(
    zoneId: string,
    hostname: string,
    tunnelId: string,
    publicationId: string,
  ): Promise<NamedDnsRecord | null> {
    const matches = (await this.records(zoneId, hostname)).filter((item) =>
      ownsDns(item, tunnelId, publicationId),
    );
    if (matches.length > 1) throw Error('cloudflare-dns-identity-ambiguous');
    return matches[0] ?? null;
  }

  /** Missing record is already absent; altered or foreign records never get deleted. */
  async removeDns(
    zoneId: string,
    hostname: string,
    recordId: string,
    tunnelId: string,
    publicationId: string,
  ): Promise<void> {
    id(recordId, ID);
    const current = (await this.records(zoneId, hostname)).find((item) => item.id === recordId);
    if (!current) return;
    if (!ownsDns(current, tunnelId, publicationId)) throw Error('cloudflare-dns-identity-mismatch');
    const result = await this.call(this.dnsPath(zoneId) + '/' + recordId, 'DELETE');
    if (object(result.result).id !== recordId) throw Error('cloudflare-dns-identity-mismatch');
  }
}
