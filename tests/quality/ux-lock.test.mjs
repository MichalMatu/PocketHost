import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createImmutableUxReader } from '../../scripts/quality/ux-lock-git-reader.mjs';
import {
  assertUxLock,
  contentDisclosureViolations,
  inspectUxChanges,
  uxPathPolicy,
} from '../../scripts/quality/check-ux-lock.mjs';
import { execFileSync as execFileSyncRaw } from 'node:child_process';

// v1 has no pre-v1 Git commits; the exact historical source witnesses are test fixtures.
const legacyFixtures = JSON.parse(readFileSync(new URL('../fixtures/ux-lock-legacy-source.json', import.meta.url), 'utf8')).sources;
function execFileSync(command, args, options) {
  if (command === 'git' && args[0] === 'show' && Object.hasOwn(legacyFixtures, args[1])) {
    const source = legacyFixtures[args[1]];
    return options?.encoding ? source : Buffer.from(source);
  }
  return execFileSyncRaw(command, args, options);
}

const file = 'apps/admin/src/app/example/panel.tsx';
function inspect(before, after, status = 'M') {
  return inspectUxChanges(
    [{ file, status }],
    () => before,
    () => after,
  );
}

test('accepted shared UX, CSS, assets, dependencies and feature deletions are frozen', () => {
  for (const target of [
    'apps/admin/src/index.css',
    'apps/admin/src/components/ui/button.tsx',
    'apps/admin/src/contexts/page-read-context.ts',
    'apps/admin/src/lib/request.ts',
    'apps/admin/src/app/example/new.css',
    'apps/admin/plugins/style.css',
    'apps/admin/public/external.html',
    'apps/admin/package.json',
    'apps/admin/package-lock.json',
    'package.json',
    'package-lock.json',
    'src/ui/example.ts',
  ])
    assert.ok(uxPathPolicy(target, 'M'), target);
  assert.ok(uxPathPolicy(file, 'D'));
  assert.ok(uxPathPolicy(file, 'T'));
  assert.equal(uxPathPolicy(file, 'A'), null);
  assert.equal(uxPathPolicy('apps/admin/plugins/example.ts', 'A'), null);
  assert.equal(uxPathPolicy('apps/admin/tests/example.test.tsx', 'A'), null);
  assert.equal(uxPathPolicy('src/modules/host/example.ts', 'A'), null);
});

test('shared foreground refresh exception admits only the exact pending-read guard', () => {
  const target = 'apps/admin/src/components/layouts/base-layout.tsx';
  const before = '        refreshDisabled={refreshDisabled}\n';
  const expected =
    '        refreshDisabled={Boolean(refreshDisabled || refreshPending || pendingReads)}\n';
  const check = (after) =>
    inspectUxChanges(
      [{ file: target, status: 'M' }],
      () => before,
      () => after,
    );
  assert.equal(uxPathPolicy(target, 'M'), null);
  for (const status of ['A', 'D', 'R', 'T']) assert.ok(uxPathPolicy(target, status));
  assert.deepEqual(check(expected), []);
  assert.ok(check(before).length);
  assert.ok(check(expected + '// unrelated\n').length);
});

test('owner-approved confirmation paths are exact and still checked for risky UX source', () => {
  const added = 'apps/admin/src/components/action-confirmation.tsx';
  const legacy = 'apps/admin/src/components/public-access-panel.tsx';
  assert.equal(uxPathPolicy(added, 'A'), null);
  assert.equal(uxPathPolicy(legacy, 'M'), null);
  for (const status of ['D', 'T', 'R']) {
    assert.ok(uxPathPolicy(added, status));
    assert.ok(uxPathPolicy(legacy, status));
  }
  assert.ok(uxPathPolicy(added, 'M'));
  assert.ok(uxPathPolicy(legacy, 'A'));
  assert.ok(uxPathPolicy('apps/admin/src/components/ui/dialog.tsx', 'M'));
  const approved = [
    { file: added, status: 'A' },
    { file: legacy, status: 'M' },
  ];
  for (const change of approved) {
    const before = () => '<Button />';
    const valid = () => '<Dialog><Button /></Dialog>';
    const invalid = () => '<div style={{ color: "red" }} />';
    assert.deepEqual(inspectUxChanges([change], before, valid), []);
    assert.ok(inspectUxChanges([change], before, invalid).length);
  }
});

test('owner-approved S8C paths admit modifications only and retain the risky source scan', () => {
  for (const target of [
    'apps/admin/src/components/traffic-panel.tsx',
    'apps/admin/src/lib/traffic-analytics.ts',
  ]) {
    assert.equal(uxPathPolicy(target, 'M'), null);
    for (const status of ['A', 'D', 'R', 'T']) assert.ok(uxPathPolicy(target, status));
    const change = [{ file: target, status: 'M' }];
    const before = () => 'const n = 1;';
    const valid = () => 'const n = 2;';
    const invalid = () => 'const p = { style: {} };';
    assert.deepEqual(inspectUxChanges(change, before, valid), []);
    assert.ok(inspectUxChanges(change, before, invalid).length);
  }
  assert.ok(uxPathPolicy('apps/admin/src/components/refresh-status.tsx', 'M'));
});

test('owner-approved Demo removal permits only the exact deletions and registration removal', () => {
  for (const target of [
    'apps/admin/src/app/owned-site/page.tsx',
    'apps/admin/src/lib/owned-project-schema.ts',
    'apps/admin/src/lib/owned-site-schema.ts',
  ]) {
    assert.equal(uxPathPolicy(target, 'D'), null);
    assert.ok(uxPathPolicy(target, 'M'));
    assert.deepEqual(
      inspectUxChanges(
        [{ file: target, status: 'D' }],
        () => '',
        () => {
          throw Error('Deleted source must not be read');
        },
      ),
      [],
    );
  }
  const target = 'apps/admin/src/config/routes.tsx';
  const registration =
    '  // PocketHost-owned test site; opt-in DEV-only actions (no external service controls)\n' +
    '  { path: "/owned-site", lazy: page(() => import("@/app/owned-site/page")) },\n';
  const unrelated = '  { path: "/sites" },\n';
  const before = registration + unrelated;
  const change = [{ file: target, status: 'M' }];
  assert.deepEqual(
    inspectUxChanges(
      change,
      () => before,
      () => unrelated,
    ),
    [],
  );
  assert.ok(
    inspectUxChanges(
      change,
      () => before,
      () => '',
    ).length,
  );
  assert.ok(
    inspectUxChanges(
      change,
      () => before,
      () => unrelated + '<div style={{}} />',
    ).length,
  );
  const config = 'apps/admin/vite.config.ts';
  const configBefore =
    'import { ownedDemoApi } from "./plugins/owned-demo-api.ts"\n' +
    'plugins: [ownedDemoApi(), ownedSiteFleetApi()]';
  const configChange = [{ file: config, status: 'M' }];
  assert.deepEqual(
    inspectUxChanges(
      configChange,
      () => configBefore,
      () => 'plugins: [ownedSiteFleetApi()]',
    ),
    [],
  );
  assert.ok(
    inspectUxChanges(
      configChange,
      () => configBefore,
      () => 'plugins: []',
    ).length,
  );
  assert.ok(uxPathPolicy('apps/admin/src/app/sites/page.tsx', 'D'));
  assert.ok(uxPathPolicy('apps/admin/src/config/navigation.ts', 'D'));
});

test('Python API registration exception preserves the exact post-Demo Vite configuration', () => {
  const root = new URL('../../', import.meta.url);
  const target = 'apps/admin/vite.config.ts';
  const before = execFileSync(
    'git',
    ['show', '0bd20b69cca0770a28d0ad4f940fbd32eaed5bd7:' + target],
    { cwd: root, encoding: 'utf8' },
  );
  const postDemo = before
    .replace('import { ownedDemoApi } from "./plugins/owned-demo-api.ts"\n', '')
    .replace('ownedDemoApi(), ', '');
  const after = readFileSync(new URL(target, root), 'utf8');
  const change = [{ file: target, status: 'M' }];
  const check = (candidate) =>
    inspectUxChanges(
      change,
      () => before,
      () => candidate,
    );
  assert.notEqual(after, postDemo);
  assert.match(after, /\/api\/v1\/python-projects/);
  assert.deepEqual(check(postDemo), []);
  assert.deepEqual(check(after), []);
  for (const candidate of [
    after.replace('host: "127.0.0.1"', 'host: "0.0.0.0"'),
    after.replace('port: 8787', 'port: 8788'),
    after.replace('nodeProjectApi(), ', ''),
    after.replace('ownedSiteFleetApi(), ', ''),
    after.replace('/api/v1/python-projects', '/api/v1/other'),
    after.replace('apply: "serve"', 'apply: "build"'),
    after.replace('configureServer(server)', 'transformIndexHtml(server)'),
    after.replace('createPythonProjectHttpApi())', 'createPythonProjectHttpApi(), extra)'),
    after + '\n// unrelated change\n',
    before,
  ]) {
    assert.notEqual(candidate, after);
    assert.ok(check(candidate).length, candidate);
  }
  for (const status of ['A', 'D', 'R', 'T']) assert.ok(uxPathPolicy(target, status));
});

test('native feature markup and ordinary utility classes are permitted', () => {
  assert.deepEqual(inspect('', '<Card><Button className="gap-2">Start</Button></Card>', 'A'), []);
  assert.deepEqual(inspect('', 'const message = "Success!";', 'A'), []);
});

test('new custom presentation and injection are refused', () => {
  for (const source of [
    '<div style={{ color: "red" }} />',
    '<div className="p-[13px]" />',
    '<div className="p-2!" />',
    '<div className="[&>span]:hidden" />',
    '<div className="bg-(--custom)" />',
    '<style>{css}</style>',
    '<link rel="stylesheet" href="external.css" />',
    '<iframe src="http://example.test" />',
    '<div dangerouslySetInnerHTML={{ __html: html }} />',
    'const p = { style: { color: "red" } };',
    'document.body.style.color = "red";',
    'document["adoptedStyleSheets"] = sheets;',
    'document.createElement("style");',
    'el.setAttribute("style", css);',
    'import "./other.css";',
    'import styled from "styled-components";',
    'import("https://example.test/ui.js");',
    '<div className={`p-${size}`} />',
  ])
    assert.ok(inspect('', source, 'A').length > 0, source);
});

test('server plugins cannot add frontend transform hooks', () => {
  const change = [{ file: 'apps/admin/plugins/example.ts', status: 'A' }];
  assert.deepEqual(
    inspectUxChanges(
      change,
      () => '',
      () => 'export const api = true;',
    ),
    [],
  );
  assert.ok(
    inspectUxChanges(
      change,
      () => '',
      () => 'const p = { transformIndexHtml() {} };',
    ).length,
  );
});

test('legacy exact occurrences are retained but not increased or modified', () => {
  const old = '<div className="p-[13px]" style={{ color: "red" }} />';
  assert.deepEqual(inspect(old, old), []);
  assert.ok(inspect(old, '<div className="p-[15px]" style={{ color: "red" }} />').length);
  assert.ok(inspect(old, '<div className="p-[13px]" style={{ color: "blue" }} />').length);
  assert.ok(inspect(old, '<>' + old + old + '</>').length);
  assert.deepEqual(inspect(old, '<Card />'), []);
});

test('exact current source satisfies immutable baseline; all normal entrypoints call the guard', () => {
  const root = new URL('../../', import.meta.url);
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  assert.equal(assertUxLock(root.pathname, head).status, 'PASS');
  for (const entry of [
    'scripts/dev/changed-checks.mjs',
    'scripts/dev/ui-sync.mjs',
    'ops/termux/fast-flow.mjs',
    'ops/termux/refresh-panel.mjs',
  ])
    assert.match(readFileSync(new URL(entry, root), 'utf8'), /assertUxLock\(/, entry);
});

test('content disclosures cannot be introduced or restored in feature screens', () => {
  const file = 'apps/admin/src/app/projects/example.tsx';
  for (const source of [
    '<details><summary>More</summary></details>',
    '<summary>More</summary>',
    'React.createElement("details", null)',
    'import { Accordion as More } from "@/components/ui/accordion"; <More />',
    'import { Collapsible } from "@/components/ui/collapsible"; <Collapsible />',
    'const More = import("@base-ui/react/accordion");',
    'import { Accordion as More } from "./ui"; <More />',
  ]) {
    assert.ok(contentDisclosureViolations(file, source).length, source);
  }
  assert.deepEqual(contentDisclosureViolations(file, '<Card><h3>Information</h3></Card>'), []);
  assert.deepEqual(
    contentDisclosureViolations(file, '<Dialog><DialogTrigger>Edit</DialogTrigger></Dialog>'),
    [],
  );
  const nav = 'apps/admin/src/components/nav-main.tsx';
  const navigation = 'import { Collapsible } from "@/components/ui/collapsible"; <Collapsible />';
  assert.deepEqual(contentDisclosureViolations(nav, navigation), []);
  assert.ok(contentDisclosureViolations(nav, navigation + ';\n<Collapsible />').length);
  assert.ok(contentDisclosureViolations(nav, '<details />').length);
});

test('preserves exact existing secondary disclosures without allowing new ones or build regressions', () => {
  const legacy = 'function Panel() { return <details><summary>More</summary></details>; }';
  assert.deepEqual(contentDisclosureViolations(file, legacy, legacy), []);
  assert.ok(contentDisclosureViolations(file, legacy + '<details />', legacy).length);
  assert.ok(contentDisclosureViolations(file, legacy.replace('Panel', 'Other'), legacy).length);
  const build = 'apps/admin/src/app/projects/views/node-build-view.tsx';
  assert.ok(contentDisclosureViolations(build, legacy, legacy).length);
  const inventory = 'apps/admin/src/app/projects/node-runtime-details.tsx';
  const existing = legacy.replace('Panel', 'NodeRuntimeDetails');
  assert.deepEqual(contentDisclosureViolations(inventory, existing, existing), []);
  const forbidden = legacy.replace('Panel', 'NodeDependencyInventory');
  assert.ok(contentDisclosureViolations(inventory, forbidden, forbidden).length);
});

test('Python sidebar exception admits only the exact owner-approved changes', () => {
  const root = new URL('../../', import.meta.url);
  for (const target of [
    'apps/admin/src/config/navigation.ts',
    'apps/admin/src/components/nav-main.tsx',
  ]) {
    const before = execFileSync(
      'git',
      ['show', '0bd20b69cca0770a28d0ad4f940fbd32eaed5bd7:' + target],
      { cwd: root, encoding: 'utf8' },
    );
    const after = readFileSync(new URL(target, root), 'utf8');
    const change = [{ file: target, status: 'M' }];
    const check = (candidate) =>
      inspectUxChanges(
        change,
        () => before,
        () => candidate,
      );
    assert.deepEqual(check(after), []);
    assert.ok(check(before).length);
    assert.ok(check(after + '\n// unrelated change\n').length);
    assert.ok(check(after.replace('/projects?runtime=python', '/other')).length);
    for (const status of ['A', 'D', 'R', 'T']) assert.ok(uxPathPolicy(target, status));
  }
});

test('GitHub route and navigation exception preserves all unrelated accepted source', () => {
  const root = new URL('../../', import.meta.url);
  for (const file of ['apps/admin/src/config/navigation.ts', 'apps/admin/src/config/routes.tsx']) {
    const before = execFileSync(
      'git',
      ['show', '0bd20b69cca0770a28d0ad4f940fbd32eaed5bd7:' + file],
      { cwd: root, encoding: 'utf8' },
    );
    const after = readFileSync(new URL(file, root), 'utf8');
    const check = (candidate) =>
      inspectUxChanges(
        [{ file, status: 'M' }],
        () => before,
        () => candidate,
      );
    assert.deepEqual(check(after), []);
    assert.ok(check(after.replace('/github"', '/unapproved"')).length);
    assert.ok(check(after.replace('/security"', '/unapproved"')).length);
    assert.ok(check(after + '\n// unrelated change\n').length);
    assert.ok(uxPathPolicy(file, 'D'));
  }
});

test('FR-04D2 app and Vite changes admit only the exact owner-approved auth integration', () => {
  const root = new URL('../../', import.meta.url);
  for (const target of ['apps/admin/src/App.tsx', 'apps/admin/vite.config.ts']) {
    const before = execFileSync(
      'git',
      ['show', '0bd20b69cca0770a28d0ad4f940fbd32eaed5bd7:' + target],
      { cwd: root, encoding: 'utf8' },
    );
    const after = readFileSync(new URL(target, root), 'utf8');
    const check = (candidate) =>
      inspectUxChanges(
        [{ file: target, status: 'M' }],
        () => before,
        () => candidate,
      );
    assert.deepEqual(check(after), []);
    for (const status of ['A', 'D', 'R', 'T']) assert.ok(uxPathPolicy(target, status));
    const negatives = target.endsWith('App.tsx')
      ? [
          after.replace('<PanelAuthGate>', '<div>'),
          after.replace('storageKey="vite-ui-theme"', 'storageKey="other"'),
          after.replace('<RouterProvider router={router} />', '<RouterProvider router={other} />'),
        ]
      : [
          after.replace('panelAuth.plugin, react()', 'react(), panelAuth.plugin'),
          after.replace('bypass: panelAuth.terminalBypass', 'bypass: () => undefined'),
          after.replace('ws: true, bypass:', 'ws: false, bypass:'),
          after.replace('target: panelAuth.terminalTarget', 'target: "http://localhost:9000"'),
        ];
    for (const candidate of [...negatives, after + '\n// unrelated change\n']) {
      assert.notEqual(candidate, after);
      assert.ok(check(candidate).length, candidate);
    }
  }
});

test('Termux Platform relocation permits only the exact workspace and Settings landing changes', () => {
  const root = new URL('../../', import.meta.url);
  for (const file of [
    'apps/admin/src/config/management-workspaces.ts',
    'apps/admin/src/config/navigation.ts',
    'apps/admin/src/components/nav-main.tsx',
  ]) {
    const before = execFileSync(
      'git',
      ['show', '0bd20b69cca0770a28d0ad4f940fbd32eaed5bd7:' + file],
      { cwd: root, encoding: 'utf8' },
    );
    const after = readFileSync(new URL(file, root), 'utf8');
    const check = (candidate) =>
      inspectUxChanges(
        [{ file, status: 'M' }],
        () => before,
        () => candidate,
      );
    assert.deepEqual(check(after), []);
    assert.ok(check(after + '\n// unrelated change\n').length);
    assert.ok(uxPathPolicy(file, 'D'));
  }
});

test('Termux diagnostics relocation is exact and rejects unrelated routing or navigation changes', () => {
  const root = new URL('../../', import.meta.url);
  for (const file of [
    'apps/admin/src/config/routes.tsx',
    'apps/admin/src/config/navigation.ts',
    'apps/admin/src/config/management-workspaces.ts',
    'apps/admin/src/components/nav-main.tsx',
  ]) {
    const before = execFileSync(
      'git',
      ['show', '0bd20b69cca0770a28d0ad4f940fbd32eaed5bd7:' + file],
      { cwd: root, encoding: 'utf8' },
    );
    const after = readFileSync(new URL(file, root), 'utf8');
    const check = (candidate) =>
      inspectUxChanges(
        [{ file, status: 'M' }],
        () => before,
        () => candidate,
      );
    assert.deepEqual(check(after), []);
    const wrong =
      file.endsWith('routes.tsx') || file.endsWith('management-workspaces.ts')
        ? after.replace('/termux/diagnostics', '/unapproved')
        : after.replace('/services/cloudflare', '/unapproved');
    assert.notEqual(wrong, after);
    assert.ok(check(wrong).length);
    if (file.endsWith('management-workspaces.ts')) {
      assert.match(after, /label: "Runit", to: "\/termux\/diagnostics"/);
      assert.match(after, /label: "Processes", to: "\/termux\/diagnostics\/processes"/);
      assert.doesNotMatch(after, /label: "Diagnostics"/);
      assert.ok(check(after.replace('label: "Processes"', 'label: "Other"')).length);
    }
    assert.ok(check(after + '\n// unrelated change\n').length);
  }
});

test('protected menu and search admit only their exact presentation edits', () => {
  const gitRead = (spec) => execFileSync('git', ['show', spec], { encoding: 'utf8' });
  const fixtures = [
    [
      'apps/admin/src/config/navigation.ts',
      '6b6b28b1c26616a3bd461fd19e092fcbc7a99fcc',
      '\nconst protectedNavigationDestinations = new Set([\n  "/dashboard", "/sites", "/projects", "/projects?runtime=python",\n])\n\nexport function navigationGroupsForEntry(protectedEntry: boolean) {\n  if (!protectedEntry) return navGroups\n  return navGroups.map(group => ({\n    ...group,\n    items: group.items.filter(item => protectedNavigationDestinations.has(item.url)),\n  })).filter(group => group.items.length > 0)\n}\n',
    ],
    [
      'apps/admin/src/components/app-sidebar.tsx',
      'f56a91c572677204ac795db992f70007277eb497',
      [
        [
          'import { navGroups } from "@/config/navigation"\n',
          'import { navigationGroupsForEntry } from "@/config/navigation"\nimport { usePanelAuth } from "@/app/security/panel-auth-client"\nimport { isProtectedPanelEntry } from "@/app/security/protected-panel-entry"\n',
        ],
        [
          '  const { isMobile, setOpenMobile, openMobile, state } = useSidebar()\n',
          '  const { isMobile, setOpenMobile, openMobile, state } = useSidebar()\n  const groups = navigationGroupsForEntry(isProtectedPanelEntry(usePanelAuth()?.status))\n',
        ],
        ['{navGroups.map(group =>', '{groups.map(group =>'],
      ],
    ],
    [
      'apps/admin/src/components/command-search.tsx',
      '9825f3705abc99229a226931f4cf2a9da6c81a7a',
      [
        [
          'import { navGroups } from "@/config/navigation"\n',
          'import { navigationGroupsForEntry } from "@/config/navigation"\nimport { usePanelAuth } from "@/app/security/panel-auth-client"\nimport { isProtectedPanelEntry } from "@/app/security/protected-panel-entry"\n',
        ],
        [
          'const groups = navGroups.map(group => ({\n  label: group.label,\n  items: group.items.filter(item => item.url.startsWith("/")),\n})).filter(group => group.items.length > 0)\n\n',
          '',
        ],
        [
          '  const navigate = useNavigate()\n',
          '  const navigate = useNavigate()\n  const groups = navigationGroupsForEntry(isProtectedPanelEntry(usePanelAuth()?.status)).map(group => ({\n    label: group.label,\n    items: group.items.filter(item => item.url.startsWith("/")),\n  })).filter(group => group.items.length > 0)\n',
        ],
      ],
    ],
  ];
  for (const [file, canonicalBlob, edits] of fixtures) {
    const before = gitRead('0bd20b69cca0770a28d0ad4f940fbd32eaed5bd7' + ':' + file);
    const canonical = gitRead(canonicalBlob);
    const expected =
      typeof edits === 'string'
        ? canonical + edits
        : edits.reduce((source, [anchor, replacement]) => {
            assert.equal(source.split(anchor).length, 2, file);
            return source.replace(anchor, replacement);
          }, canonical);
    const check = (status, after) =>
      inspectUxChanges(
        [{ file, status }],
        () => before,
        () => after,
      );
    assert.deepEqual(check('M', expected), [], file);
    for (const status of ['A', 'D', 'R', 'T']) assert.ok(check(status, expected).length, file);
    assert.ok(check('M', expected + '// unrelated\n').length, file);
    assert.ok(
      check('M', expected + '\nconst style = <div style={{ color: "red" }} />;\n').length,
      file,
    );
  }
});

test('exact installed capacity data contract admits only the two owner-scoped edits', () => {
  const statement =
    'import { HOSTING_INSTALLED_LIMIT } from "../../../../src/shared/hosting-capacity.ts"\n';
  const cases = [
    [
      'apps/admin/src/lib/node-hosting-client.ts',
      'value.projects.length > 8',
      'value.projects.length > HOSTING_INSTALLED_LIMIT',
    ],
    [
      'apps/admin/src/lib/site-fleet-schema.ts',
      'z.array(fleetSiteSchema).max(8)',
      'z.array(fleetSiteSchema).max(HOSTING_INSTALLED_LIMIT)',
    ],
  ];
  for (const [file, anchor, replacement] of cases) {
    const before = 'unchanged\n' + anchor + '\nother unchanged bytes\n';
    const expected = statement + before.replace(anchor, replacement);
    const check = (after, source = before) =>
      inspectUxChanges(
        [{ file, status: 'M' }],
        () => source,
        () => after,
      );
    assert.equal(uxPathPolicy(file, 'M'), null);
    for (const status of ['A', 'D', 'R', 'T']) assert.ok(uxPathPolicy(file, status));
    assert.deepEqual(check(expected), []);
    assert.ok(check(expected + 'unrelated\n').length);
    assert.ok(check(expected.replace(replacement, anchor)).length);
    assert.ok(check(expected, before + anchor).length);
  }
  assert.ok(uxPathPolicy('apps/admin/src/lib/request.ts', 'M'));
});

test('RA-CAP Node browser intake admits only the pinned byte-policy source', () => {
  const file = 'apps/admin/src/lib/node-source-import.ts';
  const base = '0bd20b69cca0770a28d0ad4f940fbd32eaed5bd7';
  const old = execFileSync('git', ['show', base + ':' + file], { encoding: 'utf8' });
  const next = readFileSync(file, 'utf8');
  const inspect = (before, after) =>
    inspectUxChanges(
      [{ file, status: 'M' }],
      () => before,
      () => after,
    );
  assert.notEqual(old, next);
  assert.deepEqual(inspect(old, next), []);
  const alteredDirect = next.replace(
    'class NodeDirectArtifactRequired',
    'class OtherArtifactRequired',
  );
  assert.notEqual(alteredDirect, next);
  assert.ok(inspect(old, alteredDirect).length);
  assert.ok(inspect(old, old).length);
  assert.ok(inspect(old + '// extra', next).length);
  assert.ok(inspect(old, next + '// extra').length);
  for (const status of ['A', 'D', 'R', 'T']) assert.ok(uxPathPolicy(file, status));
  assert.ok(uxPathPolicy('apps/admin/src/lib/unrelated.ts', 'M'));
});

test('batched Git reader preserves exact historical bytes, path identity and non-regular rejection', () => {
  const root = mkdtempSync(join(tmpdir(), 'pockethost-ux-reader-'));
  const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
  try {
    git(root, ['init', '-q']);
    mkdirSync(join(root, 'apps/admin/src'), { recursive: true });
    const name = 'apps/admin/src/name with space.tsx';
    const link = 'apps/admin/src/linked.tsx';
    const old = 'const old = "ż";\n';
    const next = 'const next = "Ł";\n';
    writeFileSync(join(root, name), old);
    symlinkSync('name with space.tsx', join(root, link));
    git(root, ['add', '.']);
    git(root, [
      '-c',
      'user.name=fixture',
      '-c',
      'user.email=fixture@localhost',
      'commit',
      '-qm',
      'one',
    ]);
    const first = git(root, ['rev-parse', 'HEAD']).trim();
    writeFileSync(join(root, name), next);
    git(root, ['add', '.']);
    git(root, [
      '-c',
      'user.name=fixture',
      '-c',
      'user.email=fixture@localhost',
      'commit',
      '-qm',
      'two',
    ]);
    const second = git(root, ['rev-parse', 'HEAD']).trim();
    const reader = createImmutableUxReader(root, git);
    for (const revision of [first, second]) {
      reader.prefetch(revision, [name, link, 'missing.tsx']);
      assert.equal(reader.readRegular(revision, name), git(root, ['show', revision + ':' + name]));
      assert.equal(reader.read(revision, link), git(root, ['show', revision + ':' + link]));
      assert.equal(reader.hasPath(revision, name), true);
      assert.equal(reader.hasPath(revision, 'missing.tsx'), false);
      assert.throws(() => reader.readRegular(revision, link), /non-regular/);
      assert.throws(() => reader.readRegular(revision, 'missing.tsx'), /non-regular/);
      assert.throws(() => reader.readRegular('HEAD', name), /exact tree SHA/);
    }
    assert.equal(reader.readRegular(first, name), old);
    assert.equal(reader.readRegular(second, name), next);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});
