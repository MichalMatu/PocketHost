export const ID = /^[a-f0-9]{32}$/i;
type ReadResult = { result?: unknown; result_info?: unknown };

type InventoryRead = (
  suffix: 'organizations' | 'identity_providers' | 'apps',
  page?: number,
) => Promise<ReadResult>;

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('invalid-cloudflare-response');
  return value as Record<string, unknown>;
}

export async function inspectPilotAccessInventory(hostname: string, get: InventoryRead) {
  const [organization, providers] = await Promise.all([
    get('organizations'),
    get('identity_providers'),
  ]);
  const rawIssuer = record(organization.result).auth_domain;
  if (
    typeof rawIssuer !== 'string' ||
    !/^[a-z0-9][a-z0-9-]*\.cloudflareaccess\.com$/.test(rawIssuer)
  )
    throw Error('cloudflare-organization-unverified');
  if (!Array.isArray(providers.result)) throw Error('cloudflare-provider-inventory-unverified');
  const oneTimePin = providers.result.some((item) => record(item).type === 'onetimepin');
  const cloudflare = providers.result.filter((item) => record(item).type === 'cloudflare');
  const restrictedCloudflare = cloudflare.filter((item) => {
    const config = record(item).config;
    return (
      config !== null &&
      typeof config === 'object' &&
      record(config).restrict_to_account_members === true
    );
  });
  const presentProviders = providers.result.length;
  let overlap = false;
  const matchesHostname = (value: string) => {
    const name =
      value
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .split('/')[0] ?? '';
    if (name === hostname) return true;
    return name.startsWith('*.') && hostname.endsWith(name.slice(1));
  };
  for (let page = 1; page <= 8; page++) {
    const apps = await get('apps', page);
    if (!Array.isArray(apps.result) || apps.result.length > 50)
      throw Error('cloudflare-app-inventory-unverified');
    for (const raw of apps.result) {
      const app = record(raw);
      const destinations = Array.isArray(app.destinations) ? app.destinations : [];
      const domains = [
        app.domain,
        ...(Array.isArray(app.self_hosted_domains) ? app.self_hosted_domains : []),
        ...destinations.map((rawDestination) => record(rawDestination).uri),
      ];
      if (domains.some((domain) => typeof domain === 'string' && matchesHostname(domain)))
        overlap = true;
    }
    const totalPages = apps.result_info ? record(apps.result_info).total_pages : undefined;
    if (typeof totalPages === 'number' ? page >= totalPages : apps.result.length < 50)
      return {
        issuer: 'https://' + rawIssuer,
        oneTimePin,
        overlap,
        presentProviders,
        restrictedCloudflare: restrictedCloudflare.length,
      };
  }
  throw Error('cloudflare-inventory-limit');
}

export function selectSinglePanelOwner(raw: ReadResult) {
  if (!Array.isArray(raw.result) || raw.result.length >= 50)
    throw Error('cloudflare-member-inventory-unverified');
  const total = raw.result_info ? record(raw.result_info).total_pages : undefined;
  if (typeof total === 'number' && total > 1) throw Error('cloudflare-member-inventory-unverified');
  const owners = raw.result.filter((value) => {
    const member = record(value);
    if (member.status !== 'accepted' || !Array.isArray(member.roles)) return false;
    const user = record(member.user);
    return (
      typeof user.email === 'string' &&
      /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(user.email) &&
      member.roles.some((role) =>
        /^Super Administrator(?: - All Privileges)?$/i.test(String(record(role).name)),
      )
    );
  });
  return owners.length === 1 ? String(record(record(owners[0]).user).email).toLowerCase() : null;
}

export function projectVerifiedPilotPolicy(
  expected: {
    appId: string;
    providerId: string;
    issuer: string;
    audience: string;
    owner: string;
    hostname: string;
    origin: string;
    name: unknown;
  },
  responses: {
    organization: ReadResult;
    identity: ReadResult;
    liveApp: ReadResult;
    livePolicies: ReadResult;
  },
) {
  const { appId, providerId, issuer, audience, owner, hostname, origin, name } = expected;
  const { organization, identity, liveApp, livePolicies } = responses;
  const provider = record(identity.result);
  const config = record(provider.config);
  const app = record(liveApp.result);
  const policies = livePolicies.result;
  if (
    issuer !== 'https://' + record(organization.result).auth_domain ||
    provider.id !== providerId ||
    provider.type !== 'cloudflare' ||
    config.restrict_to_account_members !== true ||
    app.id !== appId ||
    app.name !== name ||
    app.type !== 'self_hosted' ||
    app.domain !== hostname ||
    app.aud !== audience ||
    app.options_preflight_bypass === true ||
    !Array.isArray(app.allowed_idps) ||
    app.allowed_idps.length !== 1 ||
    app.allowed_idps[0] !== providerId ||
    !Array.isArray(policies) ||
    policies.length !== 1
  )
    return null;
  const policy = record(policies[0]);
  if (
    policy.name !== 'PocketHost owner only' ||
    policy.decision !== 'allow' ||
    !Array.isArray(policy.include) ||
    policy.include.length !== 1 ||
    record(record(policy.include[0]).email).email !== owner ||
    (Array.isArray(policy.exclude) && policy.exclude.length !== 0) ||
    (Array.isArray(policy.require) && policy.require.length !== 0)
  )
    return null;
  return { origin, issuer, audience, accounts: [owner] };
}

export function classifyPanelInventoryPage(items: unknown[], hostname: string, name: string) {
  const exact: Record<string, unknown>[] = [];
  let conflict = false;
  for (const appValue of items) {
    const app = record(appValue);
    const dest = Array.isArray(app.destinations) ? app.destinations : [];
    const domains = [
      app.domain,
      ...(Array.isArray(app.self_hosted_domains) ? app.self_hosted_domains : []),
      ...dest.map((value) => record(value).uri),
    ];
    const overlaps = domains.some((domain) => {
      if (typeof domain !== 'string') return false;
      const host =
        domain
          .trim()
          .toLowerCase()
          .replace(/^https?:\/\//, '')
          .split('/')[0] ?? '';
      return host === hostname || (host.startsWith('*.') && hostname.endsWith(host.slice(1)));
    });
    if (!overlaps) continue;
    if (app.domain === hostname && app.name === name && app.type === 'self_hosted') exact.push(app);
    else conflict = true;
  }
  return { exact, conflict };
}
export function readInventoryEntry(value: unknown, pattern = ID): { id: string; name: string } {
  const item = record(value);
  if (
    typeof item.id !== 'string' ||
    !pattern.test(item.id) ||
    typeof item.name !== 'string' ||
    !item.name.trim() ||
    item.name.length > 253
  )
    throw Error('invalid-cloudflare-entry');
  return { id: item.id, name: item.name };
}
export function selectInventoryAccount<T extends { id: string }>(
  accounts: T[],
  accountId?: string,
): T | null | undefined {
  const account = accountId
    ? accounts.find((item) => item.id === accountId)
    : accounts.length === 1
      ? accounts[0]
      : null;
  return account;
}

export function isLastPanelInventoryPage(raw: Record<string, unknown>, page: number) {
  const total = raw.result_info ? record(raw.result_info).total_pages : undefined;
  return typeof total === 'number' ? page >= total : (raw.result as unknown[]).length < 50;
}
export function isLastNamedInventoryPage(
  raw: Record<string, unknown>,
  page: number,
  pageSize: number,
) {
  const total = raw.result_info ? record(raw.result_info).total_pages : undefined;
  return typeof total === 'number' && Number.isInteger(total) && total >= 0
    ? page >= total
    : (raw.result as unknown[]).length < pageSize;
}
