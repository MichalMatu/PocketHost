import { createHash, randomBytes } from 'node:crypto';
import { makePanelAccount, PanelAccountStore, verifyPanelPassword } from './panel-account.ts';

const SESSION = /^[a-f0-9]{64}$/;
const IDLE_MS = 30 * 60 * 1000;
const ABSOLUTE_MS = 8 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_SESSIONS = 16;

type Session = {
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

  /** A grant is valid only for the exact initial state or recovery generation. */
  approvalBinding(action: 'setup' | 'recover'): string | null {
    const state = this.#store.read();
    if (action === 'setup') return state.kind === 'unconfigured' ? 'unconfigured' : null;
    return state.kind === 'configured' ? state.record.generation : null;
  }

  /** Internal adapter; first setup requires explicit host authorization. */
  async initializeLocal(username: unknown, password: unknown) {
    if (this.#store.read().kind !== 'unconfigured') throw new Error('Account already initialized');
    this.#store.initialize(await makePanelAccount(username, password));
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

  async login(username: unknown, password: unknown) {
    const now = this.#now();
    this.#attempts = this.#attempts.filter(
      (attempt) => now < attempt || now - attempt < LOGIN_WINDOW_MS,
    );
    if (this.#busy || this.#attempts.length >= MAX_ATTEMPTS)
      return { ok: false as const, throttled: true };
    this.#attempts.push(now);
    const state = this.#store.read();
    if (state.kind !== 'configured') return { ok: false as const, throttled: false };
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
      const token = randomBytes(32).toString('hex');
      const created = this.#now();
      this.#prune(state.record.generation, created);
      while (this.#sessions.size >= MAX_SESSIONS) {
        const oldest = this.#sessions.keys().next().value;
        if (oldest === undefined) break;
        this.#sessions.delete(oldest);
      }
      this.#sessions.set(digest(token), {
        username: state.record.username,
        generation: state.record.generation,
        created,
        lastSeen: created,
      });
      return { ok: true as const, token };
    } finally {
      this.#busy = false;
    }
  }

  authenticate(token: unknown, touch = true): { username: string } | null {
    if (typeof token !== 'string' || !SESSION.test(token)) return null;
    const state = this.#store.read();
    if (state.kind !== 'configured') {
      this.#sessions.clear();
      return null;
    }
    const now = this.#now();
    this.#prune(state.record.generation, now);
    const session = this.#sessions.get(digest(token));
    if (!session) return null;
    if (touch) session.lastSeen = now;
    return { username: session.username };
  }

  logout(token: unknown) {
    if (typeof token === 'string' && SESSION.test(token)) this.#sessions.delete(digest(token));
  }

  async changePassword(token: unknown, current: unknown, next: unknown) {
    if (this.#busy || !this.authenticate(token)) return false;
    const state = this.#store.read();
    if (state.kind !== 'configured') return false;
    this.#busy = true;
    try {
      if (!(await verifyPanelPassword(state.record, state.record.username, current))) return false;
      const replacement = await makePanelAccount(state.record.username, next);
      if (!this.authenticate(token)) return false;
      this.#store.replace(state.record.generation, replacement);
      this.#sessions.clear();
      return true;
    } finally {
      this.#busy = false;
    }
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
