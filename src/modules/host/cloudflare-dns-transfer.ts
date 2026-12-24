import type { NamedDnsRecord } from './cloudflare-named-api.ts';

const ID = /^[a-f0-9]{32}$/i;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function isExternalTunnelDns(record: NamedDnsRecord, hostname: string): boolean {
  return (
    !!record &&
    ID.test(record.id) &&
    record.name === hostname &&
    record.type === 'CNAME' &&
    record.proxied === true &&
    typeof record.content === 'string' &&
    record.content.endsWith('.cfargotunnel.com') &&
    UUID.test(record.content.slice(0, -'.cfargotunnel.com'.length)) &&
    (record.comment === null ||
      (typeof record.comment === 'string' &&
        !record.comment.startsWith('PocketHost A8 publication ')))
  );
}

function sameDns(a: NamedDnsRecord, b: NamedDnsRecord): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.type === b.type &&
    a.content === b.content &&
    a.proxied === b.proxied &&
    (a.comment || '') === (b.comment || '')
  );
}

type Effects = {
  zones: () => Promise<{ id: string; name: string }[]>;
  records: (zoneId: string, hostname: string) => Promise<NamedDnsRecord[]>;
  patch: (
    zoneId: string,
    recordId: string,
    body: { content: string | null; comment: string },
  ) => Promise<unknown>;
  owns: (record: NamedDnsRecord, tunnelId: string, publicationId: string) => boolean;
  marker: (publicationId: string) => string;
};

export class ReviewedDnsTransfer {
  private readonly effects: Effects;
  constructor(effects: Effects) {
    this.effects = effects;
  }
  /** Explicit reviewed transfer: preserve record identity and unrelated DNS attributes.
   * Normal publish never replaces an existing record. No retry of uncertain writes. */
  async reviewExistingDns(
    zoneId: string,
    hostname: string,
    expected: NamedDnsRecord,
    tunnelId: string,
  ) {
    const zone = (await this.effects.zones()).find((item) => item.id === zoneId);
    if (!zone || (hostname !== zone.name && !hostname.endsWith('.' + zone.name)))
      throw Error('cloudflare-zone-mismatch');
    if (
      !UUID.test(tunnelId) ||
      !isExternalTunnelDns(expected, hostname) ||
      expected.content === tunnelId + '.cfargotunnel.com'
    )
      throw Error('cloudflare-dns-transfer-unreviewed');
    const current = (await this.effects.records(zoneId, hostname)).filter((item) =>
      ['A', 'AAAA', 'CNAME', 'NS'].includes(item.type),
    );
    if (current.length !== 1 || !sameDns(current[0]!, expected))
      throw Error('cloudflare-dns-identity-mismatch');
    return current[0]!;
  }

  async transferExistingDns(
    zoneId: string,
    hostname: string,
    expected: NamedDnsRecord,
    tunnelId: string,
    publicationId: string,
  ): Promise<NamedDnsRecord> {
    await this.reviewExistingDns(zoneId, hostname, expected, tunnelId);
    try {
      await this.effects.patch(zoneId, expected.id, {
        content: tunnelId + '.cfargotunnel.com',
        comment: this.effects.marker(publicationId),
      });
    } catch {
      /* Reconcile exact outcome by GET only. */
    }
    const records = (await this.effects.records(zoneId, hostname)).filter((item) =>
      ['A', 'AAAA', 'CNAME', 'NS'].includes(item.type),
    );
    if (
      records.length !== 1 ||
      records[0]!.id !== expected.id ||
      !this.effects.owns(records[0]!, tunnelId, publicationId)
    )
      throw Error('cloudflare-dns-transfer-unverified');
    return records[0]!;
  }

  async restoreExistingDns(
    zoneId: string,
    hostname: string,
    expected: NamedDnsRecord,
    tunnelId: string,
    publicationId: string,
  ): Promise<void> {
    const zone = (await this.effects.zones()).find((item) => item.id === zoneId);
    if (!zone || (hostname !== zone.name && !hostname.endsWith('.' + zone.name)))
      throw Error('cloudflare-zone-mismatch');
    if (
      !UUID.test(tunnelId) ||
      !isExternalTunnelDns(expected, hostname) ||
      expected.content === tunnelId + '.cfargotunnel.com'
    )
      throw Error('cloudflare-dns-transfer-unreviewed');
    const read = async () =>
      (await this.effects.records(zoneId, hostname)).filter((item) =>
        ['A', 'AAAA', 'CNAME', 'NS'].includes(item.type),
      );
    const current = await read();
    if (current.length !== 1 || current[0]!.id !== expected.id)
      throw Error('cloudflare-dns-identity-mismatch');
    if (sameDns(current[0]!, expected)) return;
    if (!this.effects.owns(current[0]!, tunnelId, publicationId))
      throw Error('cloudflare-dns-identity-mismatch');
    try {
      await this.effects.patch(zoneId, expected.id, {
        content: expected.content,
        comment: expected.comment ?? '',
      });
    } catch {
      /* Reconcile exact outcome by GET only. */
    }
    const after = await read();
    if (after.length !== 1 || !sameDns(after[0]!, expected))
      throw Error('cloudflare-dns-transfer-unverified');
  }
}
