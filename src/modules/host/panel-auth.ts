import { createHash, randomBytes } from 'node:crypto';
import { makePanelAccount, PanelAccountStore, verifyPanelPassword } from './panel-account.ts';

const SESSION = /^[a-f0-9]{64}$/;
const IDLE_MS = 12 * 60 * 60 * 1000; // owner LAN session: idle 12h
const ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1000; // absolute 7 days
const LOGIN_WINDOW_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_SESSIONS = 16;

export type PanelSessionAudience = 'local' | 'lan' | 'remote';

type Session = {
  audience: PanelSessionAudience;
  username: string;
  generation: string;
  created: number;
  lastSeen: number;
};

function digest(token: string) {
  return createHash('sha256').update(token, 'ascii').digest('hex');
}

/** Transport-neutral single-owner auth. Sessions never persist across panel
 * process restart; account generation also invalidates sessions on local reset. */
export class PanelAuth {
  readonly #store: PanelAccountStore;
  readonly #now: () => number;
  readonly #sessions = new Map<string, Session>();
  #attempts: number[] = [];
  #busy = false;

  constructor(directory: string, now: () => number = Date.now) {
    this.#store = new PanelAccountStore(directory);
    this.#now = now;
  }

  state() {
    return this.#store.read().kind;
  }

  /** Explicit opt-in, bound to the current account generation. Invalid or
   * absent storage never grants development access. */
  developmentBinding(): string | null {
    const state = this.#store.read();
    return state.kind === 'configured' && state.record.loginRequired === false
      ? state.record.generation
      : null;
  }

  /** Disabling requires a real session. Re-enabling only reduces access.
   * Preserve credentials and invalidate all sessions and recovery grants. */
  setLoginRequired(token: unknown, required: boolean): boolean {
    if (!required && !this.authenticate(token, false)) return false;
    return this.setLoginRequiredLocal(required);
  }

  /** Only the admitted HTTP adapter or the native owner console calls this. */
  setLoginRequiredLocal(required: boolean): boolean {
    const state = this.#store.read();
    if (this.#busy || state.kind !== 'configured') return false;
    const current = state.record.loginRequired !== false;
    if (required === current) return false;
    const replacement = { ...state.record, generation: randomBytes(16).toString('hex') };
    if (required) delete replacement.loginRequired;
    else replacement.loginRequired = false;
    this.#store.replace(state.record.generation, replacement);
    this.#sessions.clear();
    this.#attempts = [];
    return true;
  }

  /** A grant is valid only for the exact initial state or recovery generation. */
  approvalBinding(action: 'setup' | 'recover'): string | null {
    const state = this.#store.read();
    if (action === 'setup') return state.kind === 'unconfigured' ? 'unconfigured' : null;
    return state.kind === 'configured' ? state.record.generation : null;
  }

  /** First setup only. The store's exclusive directory creation admits one winner. */
  async initializeLocal(username: unknown, password: unknown) {
    if (this.#store.read().kind !== 'unconfigured') throw new Error('Account already initialized');
    this.#store.initialize(await makePanelAccount(username, password));
  }

  /** First-run setup is owner-authorized on the trusted private management origin.
   * Reuse the generated account record and issue its session without another KDF. */
  async initializeAndLogin(username: unknown, password: unknown) {
    if (this.#busy || this.#store.read().kind !== 'unconfigured') return null;
    this.#busy = true;
    try {
      const account = await makePanelAccount(username, password);
      this.#store.initialize(account);
      return this.#issueSession(account.username, account.generation);
    } finally {
      this.#busy = false;
    }
  }

  /** Internal recovery adapter; approved browser recovery pins the exact generation. */
  async recoverLocal(username: unknown, password: unknown, expectedGeneration?: string) {
    const state = this.#store.read();
    if (
      state.kind !== 'configured' ||
      (expectedGeneration !== undefined && state.record.generation !== expectedGeneration)
    )
      throw new Error('Account storage requires local review');
    this.#store.replace(state.record.generation, await makePanelAccount(username, password));
    this.#sessions.clear();
  }

  async login(username: unknown, password: unknown, audience: PanelSessionAudience = 'local') {
    const now = this.#now();
    this.#attempts = this.#attempts.filter(
      (attempt) => now < attempt || now - attempt < LOGIN_WINDOW_MS,
    );
    if (this.#busy || this.#attempts.length >= MAX_ATTEMPTS)
      return { ok: false as const, throttled: true };
    this.#attempts.push(now);
    const state = this.#store.read();
    if (
      state.kind !== 'configured' ||
      (audience === 'local' && state.record.loginRequired === false)
    )
      return { ok: false as const, throttled: false };
    this.#busy = true;
    try {
      const match = await verifyPanelPassword(state.record, username, password);
      const latest = this.#store.read();
      if (
        !match ||
        latest.kind !== 'configured' ||
        latest.record.generation !== state.record.generation
      )
        return { ok: false as const, throttled: false };
      return {
        ok: true as const,
        token: this.#issueSession(state.record.username, state.record.generation, audience),
      };
    } finally {
      this.#busy = false;
    }
  }

  authenticate(
    token: unknown,
    touch = true,
    audience: PanelSessionAudience = 'local',
  ): { username: string } | null {
    if (typeof token !== 'string' || !SESSION.test(token)) return null;
    const state = this.#store.read();
    if (state.kind !== 'configured') {
      this.#sessions.clear();
      return null;
    }
    const now = this.#now();
    this.#prune(state.record.generation, now);
    const session = this.#sessions.get(digest(token));
    if (!session || session.audience !== audience) return null;
    if (touch) session.lastSeen = now;
    return { username: session.username };
  }

  logout(token: unknown, audience: PanelSessionAudience = 'local') {
    if (typeof token !== 'string' || !SESSION.test(token)) return;
    const key = digest(token);
    if (this.#sessions.get(key)?.audience === audience) this.#sessions.delete(key);
  }

  async changePassword(
    token: unknown,
    current: unknown,
    next: unknown,
    audience: PanelSessionAudience = 'local',
  ) {
    if (this.#busy || !this.authenticate(token, true, audience)) return false;
    const state = this.#store.read();
    if (state.kind !== 'configured') return false;
    this.#busy = true;
    try {
      if (!(await verifyPanelPassword(state.record, state.record.username, current))) return false;
      const replacement = await makePanelAccount(state.record.username, next);
      if (!this.authenticate(token, false, audience)) return false;
      this.#store.replace(state.record.generation, replacement);
      this.#sessions.clear();
      return true;
    } finally {
      this.#busy = false;
    }
  }

  #issueSession(username: string, generation: string, audience: PanelSessionAudience = 'local') {
    const token = randomBytes(32).toString('hex');
    const created = this.#now();
    this.#prune(generation, created);
    while (this.#sessions.size >= MAX_SESSIONS) {
      const oldest = this.#sessions.keys().next().value;
      if (oldest === undefined) break;
      this.#sessions.delete(oldest);
    }
    this.#sessions.set(digest(token), {
      username,
      generation,
      audience,
      created,
      lastSeen: created,
    });
    return token;
  }

  #prune(generation: string, now: number) {
    for (const [key, s] of this.#sessions) {
      if (
        s.generation !== generation ||
        now < s.created ||
        now < s.lastSeen ||
        now - s.created >= ABSOLUTE_MS ||
        now - s.lastSeen >= IDLE_MS
      )
        this.#sessions.delete(key);
    }
  }
}
