import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const installer = readFileSync(new URL('../../install.sh', import.meta.url), 'utf8');
const bootstrap = readFileSync(
  new URL('../../ops/termux/cold-bootstrap-standalone.mjs', import.meta.url),
  'utf8',
);
const owner = readFileSync(new URL('../../ops/termux/panel-owner.mjs', import.meta.url), 'utf8');
const packageInstall = '"$EXPECTED_PREFIX/bin/apt-get" --no-remove -y install';
const packageRefresh = '"$EXPECTED_PREFIX/bin/apt-get" -o APT::Update::Error-Mode=any update';
const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
const panelService = readFileSync(
  new URL('../../ops/termux/panel-service.sh', import.meta.url),
  'utf8',
);

test('clean install checks Termux identity and existing ownership before modifying packages', () => {
  assert.match(installer, /EXPECTED_PREFIX='\/data\/data\/com\.termux\/files\/usr'/);
  assert.match(installer, /EXPECTED_HOME='\/data\/data\/com\.termux\/files\/home'/);
  assert.match(installer, /do not install as root/);
  for (const item of [
    'pockethost-panel',
    'pockethost-panel-watch',
    'pockethost-local-agent',
    'panel-owner.json',
    'lan-gateway.json',
  ]) {
    assert.ok(
      installer.indexOf(item) > 0 && installer.indexOf(item) < installer.indexOf(packageRefresh),
    );
  }
  assert.match(installer, /checkout exists; refusing to overwrite or upgrade/);
  assert.doesNotMatch(installer, /rm -rf|killall|pkill|sudo |0\.0\.0\.0:/);
});

test('clean install pins repo origin, npm lockfiles and only PocketHost runit services', () => {
  assert.match(installer, /github\.com\/MichalMatu\/PocketHost\.git/);
  assert.ok(installer.indexOf(packageInstall) > installer.indexOf(packageRefresh));
  assert.ok(
    installer.includes(
      packageInstall + ' git curl nodejs python termux-services python-pip openssl',
    ),
  );
  assert.equal((installer.match(/npm ci --ignore-scripts/g) || []).length, 2);
  assert.match(installer, /cold-bootstrap-standalone\.mjs/);
  assert.match(installer, /existing enabled\/unknown services/);
  assert.match(bootstrap, /PocketHost-Standalone/);
  assert.match(bootstrap, /standalone-cold-staged/);
  assert.match(bootstrap, /protected-services-changed/);
  assert.match(bootstrap, /native\/local-agent\/prepare\.py/);
  assert.match(bootstrap, /prepared-disabled/);
  assert.match(bootstrap, /agent-not-disabled/);
  assert.match(owner, /standalone-cold-staged/);
  assert.match(owner, /a8-cold-staged/);
});

test('README starts with a real one-line installer and states scope clearly', () => {
  assert.ok(readme.indexOf('## Install on a fresh Termux device') < readme.indexOf('## Features'));
  assert.match(readme, /raw\.githubusercontent\.com\/MichalMatu\/PocketHost\/main\/install\.sh/);
  assert.match(readme, /Fresh-install only/);
  assert.match(readme, /docs\/INSTALLATION\.md/);
});

test('installer explains activation and prints verified first-run instructions', () => {
  for (const stage of [
    'Preparing bundled Local Agent',
    'Registering owned panel',
    'Starting panel and waiting for readiness',
    'Verifying panel identity',
  ])
    assert.ok(bootstrap.includes(stage), stage);
  assert.match(bootstrap, /PocketHost bootstrap failed at/);
  assert.match(installer, /Open in the Android browser/);
  assert.match(installer, /Panel health: verified/);
  assert.match(installer, /connect GitHub, then configure Local Agent/);
});

test('hosting requests the Termux wake-lock after identity checks and at owned panel startup', () => {
  const request = installer.indexOf('$EXPECTED_PREFIX/bin/termux-wake-lock');
  assert.ok(request > installer.indexOf('stale watchdog stage requires inspection'));
  assert.ok(request < installer.indexOf(packageRefresh));
  assert.ok(panelService.includes('"$root/ops/termux/panel-owner.mjs" "$root" "$$" || exit 111'));
  assert.ok(
    panelService.indexOf('$PREFIX/bin/termux-wake-lock') > panelService.indexOf('panel-owner.mjs'),
  );
  assert.ok(
    panelService.indexOf('$PREFIX/bin/termux-wake-lock') <
      panelService.indexOf('exec "$PREFIX/bin/node"'),
  );
  for (const source of [installer, panelService]) {
    assert.match(source, /screen-off operation is not assured/);
    assert.doesNotMatch(source, /termux-wake-unlock/);
  }
});

test('cold bootstrap prepares and qualifies shared hosting before starting the panel', () => {
  assert.ok(
    installer.indexOf('existing Python profile requires inspection') <
      installer.indexOf(packageRefresh),
  );
  assert.ok(
    installer.indexOf('existing Python selection requires inspection') <
      installer.indexOf(packageRefresh),
  );
  assert.match(bootstrap, /hosting-preparation\.ts/);
  const preparation = bootstrap.indexOf('await prepareHostingRuntime(hostingPlan)');
  const selection = bootstrap.indexOf('selectPreparedPythonProfile(hosting.profile)');
  assert.ok(preparation > bootstrap.indexOf('  createOwnedState();'));
  assert.ok(selection > preparation);
  assert.ok(selection < bootstrap.indexOf("report.stage = 'agent-prepare'"));
});

test('standard tools must start successfully before state creation and service activation', () => {
  const verify = bootstrap.indexOf('await verifyStandardHostTools()');
  assert.ok(verify > bootstrap.indexOf("report.stage = 'standard-tools-verify'"));
  const terminal = bootstrap.indexOf('await verifyTerminalRuntime()');
  assert.ok(terminal > verify);
  assert.ok(terminal < bootstrap.indexOf('  createOwnedState();'));
  assert.ok(bootstrap.includes("report.terminalRuntime = 'http-websocket-qualified'"));
  assert.ok(verify < bootstrap.indexOf("report.stage = 'agent-prepare'"));
  assert.ok(installer.indexOf(packageRefresh) < installer.indexOf(packageInstall));
  assert.match(installer, /standard package installation incomplete/);
  assert.match(installer, /await prepareStandardHostTools\(plan\)/);
  assert.ok(
    installer.indexOf('await prepareStandardHostTools(plan)') <
      installer.indexOf('service-daemon" start'),
  );
});

// Exercise the actual entrypoint with app-private paths relocated into an
// isolated fixture, all package/network/service commands replaced by stubs.
function sourceIdentityFixture(expected, actual) {
  const temp = mkdtempSync(join(tmpdir(), 'pockethost-install-pin-'));
  const prefix = join(temp, 'usr');
  const home = join(temp, 'home');
  const bin = join(prefix, 'bin');
  const root = join(home, 'Projects', 'PocketHost-Standalone');
  const log = join(temp, 'calls');
  const shell = process.env.PREFIX?.includes('/com.termux/')
    ? join(process.env.PREFIX, 'bin', 'sh')
    : '/bin/sh';
  const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";
  const stub = (name, body) =>
    writeFileSync(join(bin, name), '#!' + shell + '\nset -eu\n' + body + '\n', { mode: 0o700 });
  try {
    mkdirSync(bin, { recursive: true });
    mkdirSync(join(home, 'Projects'), { recursive: true });
    stub('id', 'printf "12345\\n"');
    stub('apt-get', 'printf "apt\\n" >> "$FIXTURE_LOG"');
    stub('termux-wake-lock', 'printf "wake\\n" >> "$FIXTURE_LOG"');
    stub('node', 'printf "node-version\\n" >> "$FIXTURE_LOG"');
    stub('npm', 'printf "npm\\n" >> "$FIXTURE_LOG"; exit 77');
    for (const name of ['curl', 'python3', 'pip', 'sv', 'sv-enable', 'service-daemon'])
      stub(name, 'printf "unexpected\\n" >> "$FIXTURE_LOG"; exit 99');
    stub(
      'git',
      `case "$1" in
      clone) printf "clone\\n" >> "$FIXTURE_LOG"; mkdir "$FIXTURE_ROOT" ;;
      -C) case "$3" in
        remote) printf "https://github.com/MichalMatu/PocketHost.git\\n" ;;
        rev-parse) printf "%s\\n" "$FIXTURE_SHA" ;;
        *) exit 98 ;;
      esac ;;
      *) exit 98 ;;
    esac`,
    );
    const program = installer
      .replace(
        "EXPECTED_PREFIX='/data/data/com.termux/files/usr'",
        'EXPECTED_PREFIX=' + quote(prefix),
      )
      .replace("EXPECTED_HOME='/data/data/com.termux/files/home'", 'EXPECTED_HOME=' + quote(home));
    assert.notEqual(program, installer);
    assert.ok(!program.includes("EXPECTED_PREFIX='/data/data/com.termux/files/usr'"));
    assert.ok(!program.includes("EXPECTED_HOME='/data/data/com.termux/files/home'"));
    const env = {
      ...process.env,
      HOME: home,
      PREFIX: prefix,
      PATH: bin + ':' + process.env.PATH,
      FIXTURE_LOG: log,
      FIXTURE_ROOT: root,
      FIXTURE_SHA: actual,
      POCKETHOST_REF: 'main',
    };
    delete env.POCKETHOST_EXPECTED_SHA;
    if (expected !== undefined) env.POCKETHOST_EXPECTED_SHA = expected;
    const run = spawnSync(shell, ['-c', program], { env, encoding: 'utf8', timeout: 10000 });
    assert.ifError(run.error);
    const calls = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];
    assert.ok(!calls.includes('unexpected'), calls.join(','));
    return { status: run.status, stderr: run.stderr, calls };
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

test('installer rejects malformed explicit source pin before wake-lock, APT or clone', () => {
  for (const pin of ['', 'a'.repeat(39), 'A'.repeat(40), 'z'.repeat(40)]) {
    const run = sourceIdentityFixture(pin, 'a'.repeat(40));
    assert.equal(run.status, 1);
    assert.match(run.stderr, /expected source commit must be a full lowercase SHA/);
    assert.deepEqual(run.calls, []);
  }
});

test('installer checks cloned exact identity before npm and preserves unpinned compatibility', () => {
  const target = 'a'.repeat(40);
  const mismatch = sourceIdentityFixture(target, 'b'.repeat(40));
  assert.equal(mismatch.status, 1);
  assert.match(mismatch.stderr, /cloned source differs from expected commit/);
  assert.ok(mismatch.calls.includes('clone'));
  assert.ok(!mismatch.calls.includes('npm'));
  for (const pin of [target, undefined]) {
    const matched = sourceIdentityFixture(pin, target);
    assert.equal(matched.status, 77);
    assert.equal(matched.calls.at(-1), 'npm');
    assert.equal(matched.calls.filter((call) => call === 'npm').length, 1);
  }
});
