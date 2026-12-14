import assert from 'node:assert/strict';
import test from 'node:test';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PanelAuth } from '../../src/modules/host/panel-auth.ts';
import {
  executeLocalPanelAccountAction,
  verifyPanelAccountDirectory,
} from '../../src/modules/host/panel-auth-local.ts';

const FIRST = 'synthetic-console-first';
const NEXT = 'synthetic-console-next';

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), 'pockethost-local-auth-'));
  t.after(() => rmSync(home, { force: true, recursive: true }));
  mkdirSync(join(home, '.local/state/pockethost'), { recursive: true, mode: 0o700 });
  const directory = verifyPanelAccountDirectory(home);
  return { home, directory, auth: new PanelAuth(directory) };
}

function prompts(values, observed) {
  let index = 0;
  return async (_label, secret) => {
    observed.push(secret);
    return values[index++];
  };
}

test('local owner setup requires matching secret prompts before a write; recovery invalidates sessions', async (t) => {
  const { auth } = fixture(t);
  const observed = [];
  await assert.rejects(
    executeLocalPanelAccountAction(auth, 'setup', prompts(['owner', FIRST, NEXT], observed)),
    /mismatched/,
  );
  assert.equal(auth.state(), 'unconfigured');
  assert.deepEqual(observed, [false, true, true]);
  await executeLocalPanelAccountAction(auth, 'setup', prompts(['owner', FIRST, FIRST], []));
  const login = await auth.login('owner', FIRST);
  assert.equal(login.ok, true);
  await assert.rejects(
    executeLocalPanelAccountAction(auth, 'setup', async () => assert.fail('unexpected prompt')),
  );
  await executeLocalPanelAccountAction(auth, 'recover', prompts(['owner', NEXT, NEXT], []));
  assert.equal(auth.authenticate(login.token), null);
  assert.equal((await auth.login('owner', NEXT)).ok, true);
});

test('local state path rejects unsafe ancestors and invalid state is never reinitialized', async (t) => {
  const { auth, home, directory } = fixture(t);
  chmodSync(join(home, '.local'), 0o777);
  assert.throws(() => verifyPanelAccountDirectory(home), /unverified/);
  chmodSync(join(home, '.local'), 0o700);
  mkdirSync(directory, { mode: 0o700 });
  symlinkSync('/nonexistent', join(directory, 'account.json'));
  for (const action of ['setup', 'recover']) {
    await assert.rejects(
      executeLocalPanelAccountAction(auth, action, async () => assert.fail('unexpected prompt')),
    );
  }
  assert.equal(auth.state(), 'invalid');
});

test('noninteractive invocation of the local command cannot activate the real owner account', () => {
  const entry = fileURLToPath(
    new URL('../../src/modules/host/panel-auth-local.ts', import.meta.url),
  );
  const result = spawnSync(process.execPath, [entry, 'setup'], {
    input: '',
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /operation refused or unconfirmed/);
});
