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

type Entry = { id: string; name: string };
type Config = { token: string; account: Entry; zone: Entry | null };
type Inventory = { accounts: Entry[]; account: Entry | null; zones: Entry[]; tunnels: Entry[] };
const ID = /^[a-f0-9]{32}$/i;
const TUNNEL_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{20,256}$/;
const PAGE_SIZE = 50;
const MAX_PAGES = 8;
const API = 'https://api.cloudflare.com/client/v4';

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('invalid-cloudflare-response');
  return value as Record<string, unknown>;
}

function entry(value: unknown, pattern = ID): Entry {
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

function validToken(value: unknown): string {
  if (typeof value !== 'string' || !TOKEN.test(value)) throw Error('invalid-cloudflare-token');
  return value;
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
      const total = raw.result_info ? record(raw.result_info).total_pages : undefined;
      if (typeof total === 'number' && Number.isInteger(total) && total >= 0) {
        if (page >= total) return items;
      } else if (raw.result.length < PAGE_SIZE) return items;
    }
    throw Error('cloudflare-inventory-limit');
  }

  private async inspect(token: string, accountId?: string): Promise<Inventory> {
    if (accountId && !ID.test(accountId)) throw Error('invalid-cloudflare-account');
    const signal = AbortSignal.timeout(15000);
    const accounts = await this.list('/accounts', token, signal);
    const account = accountId
      ? accounts.find((item) => item.id === accountId)
      : accounts.length === 1
        ? accounts[0]
        : null;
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
