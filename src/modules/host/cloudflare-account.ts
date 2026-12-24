import { randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CloudflareNamedApi } from './cloudflare-named-api.ts';
import {
  classifyPanelInventoryPage,
  inspectPilotAccessInventory,
  ID,
  isLastPanelInventoryPage,
  isLastNamedInventoryPage,
  readInventoryEntry as entry,
  selectInventoryAccount,
  projectVerifiedPilotPolicy,
  record,
  selectSinglePanelOwner,
} from './cloudflare-panel-read-projection.ts';

type Entry = { id: string; name: string };
type Config = { token: string; account: Entry; zone: Entry | null };
type Inventory = { accounts: Entry[]; account: Entry | null; zones: Entry[]; tunnels: Entry[] };
const TUNNEL_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{20,256}$/;
const PAGE_SIZE = 50;
const MAX_PAGES = 8;
const API = 'https://api.cloudflare.com/client/v4';

function validToken(value: unknown): string {
  if (typeof value !== 'string' || !TOKEN.test(value)) throw Error('invalid-cloudflare-token');
  return value;
}

function withPilotTempCleanup(tmp: string, write: () => void): void {
  let failure: { error: unknown } | undefined;
  try {
    write();
  } catch (error) {
    failure = { error };
  }
  try {
    unlinkSync(tmp);
  } catch (error) {
    if (!missing(error)) throw error;
  }
  if (failure) throw failure.error;
}

function missing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';
}

/** The account token is not a connector credential and never enters a response or task log.
 * The app-private sibling of Termux HOME/PREFIX is outside the panel's File Manager roots.
 * This is not isolation from other trusted programs running under the Termux UID.
 */
export class CloudflareAccountHost {
  private readonly file: string;
  private readonly directory: string;
  private readonly request: typeof fetch;
  constructor(
    directory = path.join(path.dirname(os.homedir()), 'pockethost-private'),
    request: typeof fetch = fetch,
  ) {
    this.directory = directory;
    this.request = request;
    this.file = path.join(directory, 'cloudflare-account.json');
  }

  private checkDirectory(create = false): void {
    if (create) {
      try {
        mkdirSync(this.directory, { mode: 0o700 });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
    }
    const info = lstatSync(this.directory);
    if (!info.isDirectory() || info.isSymbolicLink() || (info.mode & 0o077) !== 0)
      throw Error('cloudflare-storage-unavailable');
  }

  private load(): Config | null {
    let fd: number | undefined;
    try {
      this.checkDirectory();
      // A malformed or replaced FIFO must never block the local status request.
      fd = openSync(this.file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      const info = fstatSync(fd);
      if (!info.isFile() || info.nlink !== 1 || (info.mode & 0o077) !== 0 || info.size > 4096)
        throw Error('cloudflare-storage-unavailable');
      const buffer = Buffer.alloc(info.size + 1);
      let offset = 0;
      while (offset < buffer.length) {
        const count = readSync(fd, buffer, offset, buffer.length - offset, offset);
        if (!count) break;
        offset += count;
      }
      if (offset !== info.size) throw Error('cloudflare-storage-unavailable');
      const raw = record(JSON.parse(buffer.subarray(0, offset).toString('utf8')));
      return {
        token: validToken(raw.token),
        account: entry(raw.account),
        zone: raw.zone === null ? null : entry(raw.zone),
      };
    } catch (error) {
      if (missing(error)) return null;
      throw Error('cloudflare-storage-unavailable');
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  }

  status() {
    const current = this.load();
    return {
      configured: current !== null,
      account: current?.account ?? null,
      zone: current?.zone ?? null,
    };
  }

  private async apiRequest(
    url: URL,
    token: string,
    signal: AbortSignal,
    method = 'GET',
    body?: unknown,
  ): Promise<Record<string, unknown>> {
    try {
      const response = await this.request(url, {
        method,
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        redirect: 'error',
        signal,
      });
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        if (response.status === 401 || response.status === 403)
          throw Error('cloudflare-permission-denied');
        if (response.status === 409) throw Error('cloudflare-conflict');
        throw Error(method === 'GET' ? 'cloudflare-read-failed' : 'cloudflare-write-unknown');
      }
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          bytes += chunk.value.byteLength;
          if (bytes > 2 * 1024 * 1024) throw Error('cloudflare-response-limit');
          chunks.push(chunk.value);
        }
      } finally {
        await reader.cancel();
      }
      const raw = record(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      if (raw.success !== true)
        throw Error(method === 'GET' ? 'cloudflare-read-failed' : 'cloudflare-write-unknown');
      return raw;
    } catch (error) {
      // Never forward response bodies, credentials or arbitrary upstream error messages.
      if (
        error instanceof Error &&
        [
          'cloudflare-permission-denied',
          'cloudflare-conflict',
          'cloudflare-response-limit',
        ].includes(error.message)
      )
        throw error;
      throw Error(method === 'GET' ? 'cloudflare-read-failed' : 'cloudflare-write-unknown');
    }
  }

  /** Check only the chosen panel hostname; this reads existing provider state and writes nothing. */
  async readPanelPilotAccess(hostname: string) {
    if (!/^[a-z0-9][a-z0-9-]*\.[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(hostname))
      throw Error('cloudflare-panel-hostname-refused');
    const saved = this.load();
    if (!saved) throw Error('cloudflare-account-unavailable');
    const accountRoute = API + '/accounts/' + saved.account.id + '/access';
    const get = (suffix: 'organizations' | 'identity_providers' | 'apps', page?: number) => {
      const url = new URL(accountRoute + '/' + suffix);
      if (page !== undefined)
        url.search = new URLSearchParams({ page: String(page), per_page: '50' }).toString();
      return this.apiRequest(url, saved.token, AbortSignal.timeout(10000));
    };
    return inspectPilotAccessInventory(hostname, get);
  }

  /** Confirm identity eligibility without returning a real email or provisioning anything. */
  private async panelSingleOwnerEmail() {
    const saved = this.load();
    if (!saved) throw Error('cloudflare-account-unavailable');
    const url = new URL(API + '/accounts/' + saved.account.id + '/members');
    url.search = new URLSearchParams({ page: '1', per_page: '50' }).toString();
    const raw = await this.apiRequest(url, saved.token, AbortSignal.timeout(10000));
    return selectSinglePanelOwner(raw);
  }

  async readPanelAccountOwnerEligibility() {
    return { soleAcceptedSuperAdmin: (await this.panelSingleOwnerEmail()) !== null };
  }

  /** Create only the explicitly scoped Access application. This never publishes DNS or a route. */
  async prepareOwnerPanelPilot() {
    const hostname = 'panel.dlugostoi.pl';
    const name = 'PocketHost panel.dlugostoi.pl owner pilot';
    const saved = this.load();
    if (!saved) throw Error('cloudflare-account-unavailable');
    const receipt = path.join(this.directory, 'panel-access-pilot-v1.json');
    try {
      lstatSync(receipt);
      throw Error('panel-access-reconcile-existing-receipt');
    } catch (error) {
      if (!missing(error)) throw error;
    }
    const pre = await this.readPanelPilotAccess(hostname);
    if (pre.overlap || pre.restrictedCloudflare !== 1)
      throw Error('panel-access-overlap-or-identity');
    const api = this.namedApi(saved.account.id);
    const zone = (await api.zones()).find((item) => item.name === 'dlugostoi.pl');
    if (!zone || (await api.records(zone.id, hostname)).length !== 0)
      throw Error('panel-access-dns-conflict-or-unavailable');
    const owner = await this.panelSingleOwnerEmail();
    if (!owner) throw Error('panel-access-owner-unverified');
    const prefix = API + '/accounts/' + saved.account.id + '/access';
    const get = (suffix: string) =>
      this.apiRequest(new URL(prefix + suffix), saved.token, AbortSignal.timeout(10000));
    const idps = (await get('/identity_providers')).result;
    if (!Array.isArray(idps)) throw Error('panel-access-identity-unverified');
    const matching = idps
      .map(record)
      .filter(
        (item) =>
          item.type === 'cloudflare' &&
          item.config &&
          record(item.config).restrict_to_account_members === true,
      );
    const provider = matching[0]?.id;
    const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
    if (matching.length !== 1 || typeof provider !== 'string' || !uuid.test(provider))
      throw Error('panel-access-identity-unverified');
    const latest = this.load();
    if (!latest || latest.token !== saved.token || latest.account.id !== saved.account.id)
      throw Error('panel-access-account-changed');

    // Reserve a private recovery record before the one authorized provider write.
    const saveReceipt = (value: object, create: boolean) => {
      if (create) {
        const fd = openSync(receipt, 'wx', 0o600);
        try {
          writeFileSync(fd, JSON.stringify(value), 'utf8');
        } finally {
          closeSync(fd);
        }
        return;
      }
      const tmp = path.join(this.directory, '.panel-access-' + randomUUID());
      const fd = openSync(tmp, 'wx', 0o600);
      withPilotTempCleanup(tmp, () => {
        try {
          writeFileSync(fd, JSON.stringify(value), 'utf8');
        } finally {
          closeSync(fd);
        }
        renameSync(tmp, receipt);
      });
    };
    saveReceipt(
      { version: 1, status: 'pending', accountId: saved.account.id, hostname, name },
      true,
    );
    const policyName = 'PocketHost owner only';
    const created = record(
      (
        await this.apiRequest(
          new URL(prefix + '/apps'),
          saved.token,
          AbortSignal.timeout(15000),
          'POST',
          {
            name,
            domain: hostname,
            type: 'self_hosted',
            session_duration: '1h',
            allowed_idps: [provider],
            options_preflight_bypass: false,
            policies: [
              {
                name: policyName,
                decision: 'allow',
                precedence: 1,
                include: [{ email: { email: owner } }],
                exclude: [],
                require: [],
              },
            ],
          },
        )
      ).result,
    );
    if (typeof created.id !== 'string' || !uuid.test(created.id))
      throw Error('panel-access-create-unconfirmed');
    const appId = created.id;
    saveReceipt(
      {
        version: 1,
        status: 'created-unverified',
        accountId: saved.account.id,
        hostname,
        name,
        appId,
      },
      false,
    );
    const [appResponse, policyResponse] = await Promise.all([
      get('/apps/' + appId),
      get('/apps/' + appId + '/policies'),
    ]);
    const app = record(appResponse.result);
    const policies = policyResponse.result;
    if (
      app.id !== appId ||
      app.name !== name ||
      app.type !== 'self_hosted' ||
      app.domain !== hostname ||
      !Array.isArray(app.allowed_idps) ||
      app.allowed_idps.length !== 1 ||
      app.allowed_idps[0] !== provider ||
      app.options_preflight_bypass === true ||
      typeof app.aud !== 'string' ||
      !/^[a-f0-9]{64}$/.test(app.aud) ||
      !Array.isArray(policies) ||
      policies.length !== 1
    )
      throw Error('panel-access-readback-unverified');
    const policy = record(policies[0]);
    if (
      policy.name !== policyName ||
      policy.decision !== 'allow' ||
      !Array.isArray(policy.include) ||
      policy.include.length !== 1 ||
      record(record(policy.include[0]).email).email !== owner ||
      (Array.isArray(policy.exclude) && policy.exclude.length !== 0) ||
      (Array.isArray(policy.require) && policy.require.length !== 0)
    )
      throw Error('panel-access-readback-unverified');
    saveReceipt(
      {
        version: 1,
        status: 'verified',
        accountId: saved.account.id,
        hostname,
        name,
        appId,
        issuer: pre.issuer,
        audience: app.aud,
        providerId: provider,
      },
      false,
    );
    return { ownerOnly: true, exactHostname: hostname, published: false };
  }

  /** Internal listener startup only; never return this owner email or Access metadata over HTTP. */
  async loadVerifiedPanelPilotPolicy() {
    this.checkDirectory();
    const receipt = path.join(this.directory, 'panel-access-pilot-v1.json');
    let value: Record<string, unknown>;
    try {
      const fd = openSync(receipt, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const info = fstatSync(fd);
        if (
          !info.isFile() ||
          (info.mode & 0o077) !== 0 ||
          info.uid !== process.getuid?.() ||
          info.size < 1 ||
          info.size > 8192
        )
          return null;
        const buffer = Buffer.alloc(info.size);
        if (readSync(fd, buffer, 0, info.size, 0) !== info.size) return null;
        value = record(JSON.parse(buffer.toString('utf8')));
      } finally {
        closeSync(fd);
      }
    } catch (error) {
      if (missing(error)) return null;
      throw Error('panel-pilot-receipt-unverified');
    }
    return this.verifyPanelPilotPolicyRecord(value);
  }

  private async verifyPanelPilotPolicyRecord(value: Record<string, unknown>) {
    const hostname = 'panel.dlugostoi.pl';
    if (
      value.version !== 1 ||
      value.status !== 'verified' ||
      value.hostname !== hostname ||
      value.name !== 'PocketHost panel.dlugostoi.pl owner pilot'
    )
      return null;
    const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
    const { appId, providerId, issuer, audience } = value;
    if (
      typeof appId !== 'string' ||
      !uuid.test(appId) ||
      typeof providerId !== 'string' ||
      !uuid.test(providerId) ||
      typeof audience !== 'string' ||
      !/^[a-f0-9]{64}$/.test(audience) ||
      typeof issuer !== 'string' ||
      !/^https:\/\/[a-z0-9][a-z0-9-]*\.cloudflareaccess\.com$/.test(issuer)
    )
      return null;
    const saved = this.load();
    if (!saved || saved.account.id !== value.accountId) return null;
    const origin = 'https://' + hostname;
    const prefix = API + '/accounts/' + saved.account.id + '/access';
    const get = (suffix: string) =>
      this.apiRequest(new URL(prefix + suffix), saved.token, AbortSignal.timeout(10000));
    const owner = await this.panelSingleOwnerEmail();
    if (!owner) return null;
    const [organization, identity, liveApp, livePolicies] = await Promise.all([
      get('/organizations'),
      get('/identity_providers/' + providerId),
      get('/apps/' + appId),
      get('/apps/' + appId + '/policies'),
    ]);
    return projectVerifiedPilotPolicy(
      { appId, providerId, issuer, audience, owner, hostname, origin, name: value.name },
      { organization, identity, liveApp, livePolicies },
    );
  }

  /** Explicit manual-app reconciliation only. It never writes to the Cloudflare API. */
  async reconcileOwnerCreatedPanelAccess() {
    this.checkDirectory();
    const hostname = 'panel.dlugostoi.pl';
    const name = 'PocketHost panel.dlugostoi.pl owner pilot';
    const saved = this.load();
    if (!saved) throw Error('cloudflare-account-unavailable');
    const receipt = path.join(this.directory, 'panel-access-pilot-v1.json');
    const readPending = () => {
      const fd = openSync(receipt, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const info = fstatSync(fd);
        if (
          !info.isFile() ||
          info.uid !== process.getuid?.() ||
          (info.mode & 0o077) !== 0 ||
          info.size < 1 ||
          info.size > 8192
        )
          throw Error('panel-pilot-receipt-unverified');
        const bytes = Buffer.alloc(info.size);
        if (readSync(fd, bytes, 0, info.size, 0) !== info.size)
          throw Error('panel-pilot-receipt-unverified');
        const raw = bytes.toString('utf8');
        const existing = record(JSON.parse(raw));
        if (
          existing.version !== 1 ||
          existing.status !== 'pending' ||
          existing.hostname !== hostname ||
          existing.name !== name ||
          existing.accountId !== saved.account.id ||
          existing.appId !== undefined
        )
          throw Error('panel-pilot-manual-reconcile-refused');
        return raw;
      } finally {
        closeSync(fd);
      }
    };
    const pending = readPending();
    const prefix = API + '/accounts/' + saved.account.id + '/access';
    const get = (suffix: 'apps' | 'organizations', page?: number) => {
      const url = new URL(prefix + '/' + suffix);
      if (page !== undefined)
        url.search = new URLSearchParams({ page: String(page), per_page: '50' }).toString();
      return this.apiRequest(url, saved.token, AbortSignal.timeout(10000));
    };
    const exact: Record<string, unknown>[] = [];
    let conflict = false;
    let complete = false;
    for (let page = 1; page <= 8; page++) {
      const raw = await get('apps', page);
      if (!Array.isArray(raw.result) || raw.result.length > 50)
        throw Error('cloudflare-app-inventory-unverified');
      const classified = classifyPanelInventoryPage(raw.result, hostname, name);
      exact.push(...classified.exact);
      if (classified.conflict) conflict = true;
      if (isLastPanelInventoryPage(raw, page)) {
        complete = true;
        break;
      }
    }
    const app = exact[0];
    if (
      !complete ||
      conflict ||
      exact.length !== 1 ||
      !app ||
      !Array.isArray(app.allowed_idps) ||
      app.allowed_idps.length !== 1
    )
      return { verified: false, writes: 0 };
    const organization = record((await get('organizations')).result);
    const candidate = {
      version: 1,
      status: 'verified',
      accountId: saved.account.id,
      hostname,
      name,
      appId: app.id,
      providerId: app.allowed_idps[0],
      audience: app.aud,
      issuer: 'https://' + organization.auth_domain,
    };
    const verified = await this.verifyPanelPilotPolicyRecord(candidate);
    if (!verified || readPending() !== pending) return { verified: false, writes: 0 };
    const tmp = path.join(this.directory, '.panel-access-adoption-' + randomUUID());
    const fd = openSync(tmp, 'wx', 0o600);
    withPilotTempCleanup(tmp, () => {
      try {
        writeFileSync(fd, JSON.stringify(candidate), 'utf8');
      } finally {
        closeSync(fd);
      }
      renameSync(tmp, receipt);
    });
    return { verified: true, writes: 0 };
  }

  /** Internal backend capability, bound to the selected saved account. */
  namedApi(accountId: string): CloudflareNamedApi {
    const current = this.load();
    if (!current || current.account.id !== accountId) throw Error('cloudflare-account-unavailable');
    return new CloudflareNamedApi(
      accountId,
      async (route, method, query, body) => {
        const saved = this.load();
        if (!saved || saved.account.id !== accountId) throw Error('cloudflare-account-unavailable');
        const url = new URL(API + route);
        url.search = new URLSearchParams(query).toString();
        return this.apiRequest(url, saved.token, AbortSignal.timeout(15000), method, body);
      },
      async () => {
        const saved = this.load();
        if (!saved || saved.account.id !== accountId) throw Error('cloudflare-account-unavailable');
        return this.list(
          '/zones',
          saved.token,
          AbortSignal.timeout(15000),
          {
            'account.id': accountId,
          },
          ID,
          accountId,
        );
      },
    );
  }

  private async list(
    route: string,
    token: string,
    signal: AbortSignal,
    query: Record<string, string> = {},
    pattern = ID,
    accountId?: string,
  ): Promise<Entry[]> {
    const items: Entry[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = new URL(API + route);
      url.search = new URLSearchParams({
        ...query,
        page: String(page),
        per_page: String(PAGE_SIZE),
      }).toString();
      const raw = await this.apiRequest(url, token, signal);
      if (raw.success !== true || !Array.isArray(raw.result) || raw.result.length > PAGE_SIZE)
        throw Error('cloudflare-read-failed');
      for (const value of raw.result) {
        const item = entry(value, pattern);
        if (accountId && record(record(value).account).id !== accountId)
          throw Error('cloudflare-account-mismatch');
        if (item.name.includes(token) || items.some((existing) => existing.id === item.id))
          throw Error('invalid-cloudflare-entry');
        items.push(item);
      }
      if (isLastNamedInventoryPage(raw, page, PAGE_SIZE)) return items;
    }
    throw Error('cloudflare-inventory-limit');
  }

  private async inspect(token: string, accountId?: string): Promise<Inventory> {
    if (accountId && !ID.test(accountId)) throw Error('invalid-cloudflare-account');
    const signal = AbortSignal.timeout(15000);
    const accounts = await this.list('/accounts', token, signal);
    const account = selectInventoryAccount(accounts, accountId);
    if (accountId && !account) throw Error('cloudflare-account-unavailable');
    if (!account) return { accounts, account: null, zones: [], tunnels: [] };
    const [zones, tunnels] = await Promise.all([
      this.list('/zones', token, signal, { 'account.id': account.id }, ID, account.id),
      this.list(
        '/accounts/' + account.id + '/cfd_tunnel',
        token,
        signal,
        { is_deleted: 'false' },
        TUNNEL_ID,
      ),
    ]);
    return { accounts, account, zones, tunnels };
  }

  async test(token?: string, accountId?: string): Promise<Inventory> {
    const current = token ? null : this.load();
    return this.inspect(validToken(token || current?.token), accountId || current?.account.id);
  }

  async save(token: string | undefined, accountId: string, zoneId: string) {
    const current = this.load();
    const credential = validToken(token || current?.token);
    if (!ID.test(accountId) || (zoneId !== '' && !ID.test(zoneId)))
      throw Error('invalid-cloudflare-selection');
    const inventory = await this.inspect(credential, accountId);
    const account = inventory.account;
    const zone = zoneId ? inventory.zones.find((item) => item.id === zoneId) : null;
    if (!account || (zoneId && !zone)) throw Error('cloudflare-selection-unavailable');
    this.checkDirectory(true);
    const tmp = path.join(this.directory, '.cloudflare-' + randomUUID());
    const fd = openSync(tmp, 'wx', 0o600);
    try {
      try {
        writeFileSync(
          fd,
          JSON.stringify({ token: credential, account, zone: zone ?? null }) + '\n',
        );
      } finally {
        closeSync(fd);
      }
      renameSync(tmp, this.file);
    } catch (error) {
      // Only clean the temporary file this operation exclusively created.
      try {
        unlinkSync(tmp);
      } catch (cleanupError) {
        if (!missing(cleanupError)) throw Error('cloudflare-storage-unavailable');
      }
      throw error;
    }
    return { ...this.status(), inventory };
  }

  remove() {
    try {
      this.checkDirectory();
      unlinkSync(this.file);
    } catch (error) {
      if (!missing(error)) throw error;
    }
    return this.status();
  }
}
