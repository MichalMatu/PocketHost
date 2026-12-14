import { createHash, randomBytes } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  unlinkSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { writeAtomicReplacement } from './atomic-replacement.ts';

export type PanelApprovalAction = 'setup' | 'recover';

const HEX = /^[a-f0-9]{64}$/;
const BINDING = /^(unconfigured|[a-f0-9]{32})$/;
const TTL = 10 * 60 * 1000;

type Approval = {
  action: PanelApprovalAction;
  code: string;
  binding: string;
  expires: number;
};

export function panelApprovalCode(action: PanelApprovalAction, proof: unknown): string {
  if ((action !== 'setup' && action !== 'recover') || typeof proof !== 'string' || !HEX.test(proof))
    throw new Error('Invalid approval request');
  return createHash('sha256')
    .update(action + ':' + proof, 'ascii')
    .digest('hex');
}

/** One host-approved, browser-bound, expiring grant. Only its non-secret
 * identifier is sent through the independently paired Agent transport. */
export class PanelApproval {
  readonly #file: string;
  readonly #lock: string;
  readonly #now: () => number;

  constructor(accountDirectory: string, now = Date.now) {
    this.#file = join(dirname(accountDirectory), 'panel-auth-approval.json');
    this.#lock = this.#file + '.lock';
    this.#now = now;
  }

  #verifyParent() {
    const uid = process.getuid?.();
    const stat = lstatSync(dirname(this.#file));
    if (uid === undefined || !stat.isDirectory() || stat.uid !== uid || (stat.mode & 0o022) !== 0)
      throw new Error('Approval storage unverified');
  }

  #read(): Approval | null {
    this.#verifyParent();
    let fd: number;
    try {
      fd = openSync(this.#file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
    try {
      const stat = fstatSync(fd);
      if (
        !stat.isFile() ||
        stat.uid !== process.getuid?.() ||
        stat.nlink !== 1 ||
        (stat.mode & 0o777) !== 0o600 ||
        stat.size > 1024 ||
        stat.size < 1
      )
        throw new Error('Approval storage unverified');
      const value = JSON.parse(readFileSync(fd, 'utf8')) as Approval;
      if (
        !value ||
        Object.keys(value).length !== 4 ||
        (value.action !== 'setup' && value.action !== 'recover') ||
        typeof value.code !== 'string' ||
        !HEX.test(value.code) ||
        typeof value.binding !== 'string' ||
        !BINDING.test(value.binding) ||
        !Number.isSafeInteger(value.expires)
      )
        throw new Error('Invalid approval record');
      return value;
    } finally {
      closeSync(fd);
    }
  }

  #locked<T>(operation: () => T): T {
    this.#verifyParent();
    const fd = openSync(this.#lock, 'wx', 0o600);
    try {
      return operation();
    } finally {
      closeSync(fd);
      unlinkSync(this.#lock);
    }
  }

  approve(action: PanelApprovalAction, code: string, binding: string) {
    if (
      (action !== 'setup' && action !== 'recover') ||
      !HEX.test(code) ||
      !BINDING.test(binding) ||
      (action === 'setup') !== (binding === 'unconfigured')
    )
      throw new Error('Invalid approval');
    this.#locked(() => {
      this.#read();
      writeAtomicReplacement(
        this.#file + '.' + randomBytes(16).toString('hex'),
        this.#file,
        JSON.stringify({ action, code, binding, expires: this.#now() + TTL }) + '\n',
        { flush: true },
      );
    });
  }

  ready(action: PanelApprovalAction, code: string, binding: string): boolean {
    const value = this.#read();
    const now = this.#now();
    return (
      !!value &&
      value.action === action &&
      value.code === code &&
      value.binding === binding &&
      value.expires > now &&
      value.expires <= now + TTL
    );
  }

  consume(action: PanelApprovalAction, code: string, binding: string): boolean {
    return this.#locked(() => {
      if (!this.ready(action, code, binding)) return false;
      unlinkSync(this.#file);
      return true;
    });
  }
}
