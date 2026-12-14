import assert from 'node:assert/strict';
import test from 'node:test';
import { chmodSync, lstatSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PanelAuth } from '../../src/modules/host/panel-auth.ts';

const FIRST = 'synthetic-fixture-first';
const NEXT = 'synthetic-fixture-next';
const RECOVERED = 'synthetic-fixture-recovery';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'pockethost-panel-auth-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const directory = join(root, 'panel-auth');
  let now = 100000;
  return { directory, auth: new PanelAuth(directory, () => now), advance: (ms) => (now += ms) };
}

test('local setup persists exactly one account; password is salted and never stored in plaintext', async (t) => {
  const { directory, auth } = fixture(t);
  assert.equal(auth.state(), 'unconfigured');
  await assert.rejects(auth.initializeLocal('owner', 'short'));
  assert.equal(auth.state(), 'unconfigured');
  await auth.initializeLocal('owner', FIRST);
  assert.equal(auth.state(), 'configured');
  await assert.rejects(auth.initializeLocal('other', NEXT));
  const file = join(directory, 'account.json');
  const raw = readFileSync(file, 'utf8');
  assert.equal(raw.includes(FIRST), false);
  assert.equal(lstatSync(directory).mode & 0o777, 0o700);
  assert.equal(lstatSync(file).mode & 0o777, 0o600);
  assert.equal(lstatSync(file).nlink, 1);
  assert.equal(JSON.parse(raw).hash.length, 64);
  assert.equal(JSON.parse(raw).salt.length, 32);
  const reopened = new PanelAuth(directory);
  assert.equal((await reopened.login('owner', FIRST)).ok, true);
});

test('wrong login is generic, attempts bounded, success returns a revocable expiring session', async (t) => {
  const { auth, advance } = fixture(t);
  await auth.initializeLocal('owner', FIRST);
  assert.deepEqual(await auth.login('wrong', FIRST), { ok: false, throttled: false });
  for (let i = 0; i < 4; i++) {
    assert.deepEqual(await auth.login('owner', NEXT), { ok: false, throttled: false });
  }
  assert.deepEqual(await auth.login('owner', FIRST), { ok: false, throttled: true });
  advance(60001);
  const login = await auth.login('owner', FIRST);
  assert.equal(login.ok, true);
  assert.deepEqual(auth.authenticate(login.token), { username: 'owner' });
  assert.equal(auth.authenticate('0'.repeat(64)), null);
  advance(30 * 60 * 1000);
  assert.equal(auth.authenticate(login.token), null);
  const later = await auth.login('owner', FIRST);
  assert.equal(later.ok, true);
  auth.logout(later.token);
  assert.equal(auth.authenticate(later.token), null);
});

test('password change and independent local recovery revoke prior sessions, account survives process restart', async (t) => {
  const { directory, auth } = fixture(t);
  await auth.initializeLocal('owner', FIRST);
  const first = await auth.login('owner', FIRST);
  const second = await auth.login('owner', FIRST);
  assert.equal(await auth.changePassword(first.token, NEXT, RECOVERED), false);
  assert.deepEqual(auth.authenticate(second.token), { username: 'owner' });
  assert.equal(await auth.changePassword(first.token, FIRST, NEXT), true);
  assert.equal(auth.authenticate(first.token), null);
  assert.equal(auth.authenticate(second.token), null);
  assert.equal((await auth.login('owner', FIRST)).ok, false);
  const after = await auth.login('owner', NEXT);
  assert.equal(after.ok, true);
  const independent = new PanelAuth(directory);
  assert.equal(independent.authenticate(after.token), null);
  await independent.recoverLocal('owner', RECOVERED);
  assert.equal(auth.authenticate(after.token), null);
  assert.equal((await independent.login('owner', NEXT)).ok, false);
  assert.equal((await independent.login('owner', RECOVERED)).ok, true);
});

test('missing or unsafe account after initialization fails closed, symlinks are not followed', async (t) => {
  const { directory, auth } = fixture(t);
  await auth.initializeLocal('owner', FIRST);
  const login = await auth.login('owner', FIRST);
  const file = join(directory, 'account.json');
  chmodSync(file, 0o644);
  assert.equal(auth.state(), 'invalid');
  assert.equal(auth.authenticate(login.token), null);
  chmodSync(file, 0o600);
  rmSync(file);
  assert.equal(auth.state(), 'invalid');
  await assert.rejects(auth.initializeLocal('owner', NEXT));
  symlinkSync('/nonexistent', file);
  assert.equal(auth.state(), 'invalid');
});
