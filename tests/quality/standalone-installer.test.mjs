import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
