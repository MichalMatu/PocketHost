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
  hasNativeConsoleAncestry,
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

test('native console admission requires positive bounded Termux ancestry', () => {
  const local = new Map([
    [10, { parent: 20, kind: 'shell' }],
    [20, { parent: 30, kind: 'shell' }],
    [30, { parent: 1, kind: 'app' }],
  ]);
  assert.equal(
    hasNativeConsoleAncestry(10, (pid) => local.get(pid)),
    true,
  );
  for (const kind of ['other', undefined]) {
    const remote = new Map(local);
    remote.set(20, { parent: 30, kind });
    assert.equal(
      hasNativeConsoleAncestry(10, (pid) => remote.get(pid)),
      false,
    );
  }
  local.set(20, { parent: 10, kind: 'shell' });
  assert.equal(
    hasNativeConsoleAncestry(10, (pid) => local.get(pid)),
    false,
  );
  assert.equal(
    hasNativeConsoleAncestry(10, () => {
      throw new Error('unreadable process');
    }),
    false,
  );
});

test('cancelled interactive setup does not write an account', async (t) => {
  const { auth } = fixture(t);
  const abort = new AbortController();
  const ask = prompts(['owner', FIRST, FIRST], []);
  await assert.rejects(
    executeLocalPanelAccountAction(
      auth,
      'setup',
      async (label, secret) => {
        const answer = await ask(label, secret);
        if (label === 'Repeat password: ') abort.abort();
        return answer;
      },
      abort.signal,
    ),
    /aborted/,
  );
  assert.equal(auth.state(), 'unconfigured');
});

test('native owner mode changes preserve credentials and independent processes observe revocation', async (t) => {
  const { directory, auth } = fixture(t);
  await auth.initializeLocal('owner', FIRST);
  const session = await auth.login('owner', FIRST);
  const local = new PanelAuth(directory);
  assert.equal(local.setLoginRequiredLocal(false), true);
  assert.ok(auth.developmentBinding());
  assert.equal(auth.authenticate(session.token), null);
  assert.equal((await auth.login('owner', FIRST)).ok, false);
  assert.equal(local.setLoginRequiredLocal(true), true);
  assert.equal(auth.developmentBinding(), null);
  assert.equal((await auth.login('owner', FIRST)).ok, true);
  const entry = fileURLToPath(
    new URL('../../src/modules/host/panel-auth-local.ts', import.meta.url),
  );
  for (const action of ['login-off', 'login-on']) {
    const result = spawnSync(process.execPath, [entry, action], {
      input: '',
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /operation refused or unconfirmed/);
  }
});
