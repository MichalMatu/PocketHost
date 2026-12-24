import test from 'node:test';
import assert from 'node:assert/strict';
import {
  needsChangedTestDependencies,
  planChangedChecks,
} from '../../scripts/dev/changed-checks-policy.mjs';

test('dependency graph scanning is skipped for docs, tests and scripts-only changes', () => {
  for (const changed of [
    ['AGENTS.md', 'docs/HANDOFF_NEXT_CHAT.md'],
    ['tests/quality/dev-changed-checks.test.mjs'],
    ['apps/admin/tests/site-fleet.interaction.test.tsx'],
    ['scripts/dev/verify-changed.mjs', 'tests/quality/dev-verify-changed.test.mjs'],
    ['apps/admin/src/app/sites/styles.css'],
  ]) {
    assert.equal(needsChangedTestDependencies(changed), false);
  }
});

test('dependency graph scanning remains required for changed active source modules', () => {
  for (const changed of [
    ['src/modules/host/site-fleet-host.ts'],
    ['src/modules/host/site-fleet-server.mjs'],
    ['apps/admin/src/app/sites/page.tsx'],
    ['apps/admin/src/app/sites/site-client.ts', 'docs/HANDOFF_NEXT_CHAT.md'],
  ]) {
    assert.equal(needsChangedTestDependencies(changed), true);
  }
});

test('deleted source does not scan removed imports; another changed source still does', () => {
  const deleted = ['apps/admin/src/app/old/page.tsx'];
  assert.equal(
    needsChangedTestDependencies(
      [...deleted, 'tests/quality/admin-preservation.test.mjs'],
      deleted,
    ),
    false,
  );
  assert.equal(
    needsChangedTestDependencies([...deleted, 'apps/admin/src/app/sites/page.tsx'], deleted),
    true,
  );
  // The planner still requires deletion impact checks; skipping the graph
  // must not downgrade or bypass its explicit conservative review.
  const plan = planChangedChecks(deleted, {}, { deletedPaths: deleted });
  assert.ok(command(plan, 'admin incremental typecheck'));
  assert.ok(command(plan, 'ui tests'));
});

const deps = {
  'tests/quality/hosting-registry-store.test.mjs': [
    'tests/quality/hosting-registry-store.test.mjs',
    'src/modules/host/hosting-registry-store.ts',
    'src/shared/hosting-registry.ts',
  ],
  'tests/quality/hosting-registry.test.mjs': [
    'tests/quality/hosting-registry.test.mjs',
    'src/shared/hosting-registry.ts',
  ],
  'apps/admin/tests/shizuku-page.interaction.test.tsx': [
    'apps/admin/tests/shizuku-page.interaction.test.tsx',
    'apps/admin/src/app/shizuku/page.tsx',
  ],
};

function command(plan, label) {
  return plan.commands.find((item) => item.label === label);
}

test('documentation-only delta runs no source tests, builds or typechecks', () => {
  const plan = planChangedChecks(['AGENTS.md', 'docs/DEV_ITERATION.md'], deps);
  assert.deepEqual(command(plan, 'docs').argv, [
    'node',
    'scripts/quality/check-docs.mjs',
    '--changed',
    'AGENTS.md',
    'docs/DEV_ITERATION.md',
  ]);
  assert.ok(command(plan, 'changed markdown lint'));
  assert.ok(command(plan, 'changed-file format'));
  assert.equal(command(plan, 'node tests'), undefined);
  assert.equal(command(plan, 'ui tests'), undefined);
  assert.equal(command(plan, 'root incremental typecheck'), undefined);
  assert.equal(command(plan, 'admin incremental typecheck'), undefined);
  assert.deepEqual(plan.review, []);
});

test('scoped source AGENTS Markdown is documentation, not missing test coverage', () => {
  const changed = ['src/AGENTS.md', 'src/modules/host/AGENTS.md', 'src/shared/AGENTS.md'];
  const plan = planChangedChecks(changed, deps);
  assert.deepEqual(plan.review, []);
  assert.deepEqual(command(plan, 'docs').argv.slice(3), changed);
  assert.ok(command(plan, 'changed markdown lint'));
  assert.ok(command(plan, 'changed-file format'));
  assert.equal(command(plan, 'node tests'), undefined);
  assert.equal(command(plan, 'ui tests'), undefined);
  assert.equal(command(plan, 'root incremental typecheck'), undefined);
  assert.equal(command(plan, 'boundaries'), undefined);
});

test('backend delta selects only dependent Node tests with incremental typecheck', () => {
  const plan = planChangedChecks(['src/shared/hosting-registry.ts'], deps);
  const node = command(plan, 'node tests');
  assert.deepEqual(node.argv.slice(2), [
    'tests/quality/hosting-registry-store.test.mjs',
    'tests/quality/hosting-registry.test.mjs',
  ]);
  assert.ok(command(plan, 'boundaries'));
  assert.ok(command(plan, 'root incremental typecheck'));
  assert.equal(command(plan, 'ui tests'), undefined);
  assert.deepEqual(plan.review, []);
});

test('UI delta selects only dependent interaction test and incremental admin typecheck', () => {
  const plan = planChangedChecks(['apps/admin/src/app/shizuku/page.tsx'], deps);
  const ui = command(plan, 'ui tests');
  assert.deepEqual(ui.argv.slice(-1), ['tests/shizuku-page.interaction.test.tsx']);
  assert.ok(command(plan, 'admin incremental typecheck'));
  assert.equal(command(plan, 'node tests'), undefined);
  assert.equal(command(plan, 'admin changed-file lint'), undefined);
  assert.equal(command(plan, 'structure'), undefined);
  assert.deepEqual(plan.review, []);
});

test('a changed UI test runs only itself, without admin lint, build or other suites', () => {
  const plan = planChangedChecks(['apps/admin/tests/shizuku-page.interaction.test.tsx'], deps);
  assert.deepEqual(
    plan.commands.map((item) => item.label),
    ['ui tests', 'changed-file format'],
  );
  assert.deepEqual(command(plan, 'ui tests').argv.slice(-1), [
    'tests/shizuku-page.interaction.test.tsx',
  ]);
  assert.deepEqual(plan.review, []);
});

test('a changed Node test does not automatically run unrelated structure or other tests', () => {
  const path = 'tests/quality/hosting-registry.test.mjs';
  const plan = planChangedChecks([path], deps);
  assert.deepEqual(command(plan, 'node tests').argv, ['node', '--test', path]);
  assert.equal(command(plan, 'structure'), undefined);
  assert.equal(command(plan, 'admin changed-file lint'), undefined);
  assert.equal(command(plan, 'ui tests'), undefined);
});

test('admin ESLint is periodic and opt-in, not automatic for every UI change', () => {
  const changed = [
    'apps/admin/src/app/shizuku/page.tsx',
    'apps/admin/tests/shizuku-page.interaction.test.tsx',
  ];
  const normal = planChangedChecks(changed, deps);
  assert.equal(command(normal, 'admin changed-file lint'), undefined);
  assert.ok(command(normal, 'ui tests'));
  assert.ok(command(normal, 'admin incremental typecheck'));

  const periodic = planChangedChecks(changed, deps, { includeAdminLint: true });
  assert.deepEqual(command(periodic, 'admin changed-file lint').argv.slice(-2), [
    'src/app/shizuku/page.tsx',
    'tests/shizuku-page.interaction.test.tsx',
  ]);
});

test('route preservation receives explicit test even if source is read as text', () => {
  const plan = planChangedChecks(['apps/admin/src/config/navigation.ts']);
  assert.ok(command(plan, 'node tests').argv.includes('tests/quality/admin-preservation.test.mjs'));
  assert.deepEqual(plan.review, []);
});

test('unmapped code and dependency manifests cannot silently report full coverage', () => {
  const plan = planChangedChecks(['src/modules/host/new-dangerous-command.ts', 'package.json']);
  assert.ok(plan.review.some((line) => line.includes('No known test dependency')));
  assert.ok(plan.review.some((line) => line.includes('Explicit impact review')));
  assert.equal(command(plan, 'node tests'), undefined);
});

test('changed test is run once and invalid paths are rejected', () => {
  const plan = planChangedChecks(
    [
      'tests/quality/hosting-registry.test.mjs',
      'tests/quality/hosting-registry.test.mjs',
      '../../dangerous',
    ],
    deps,
  );
  assert.deepEqual(command(plan, 'node tests').argv.slice(2), [
    'tests/quality/hosting-registry.test.mjs',
  ]);
  assert.equal(plan.review.length, 1);
});

test('exact Vite DEV API config change requires targeted contract and UI checks', () => {
  const plan = planChangedChecks(['apps/admin/vite.config.ts'], deps);
  assert.deepEqual(plan.review, []);
  assert.ok(command(plan, 'admin incremental typecheck'));
  assert.ok(command(plan, 'node tests').argv.includes('tests/quality/admin-preservation.test.mjs'));
  const ui = command(plan, 'ui tests').argv;
  assert.ok(ui.includes('tests/termux-admin.interaction.test.tsx'));
  assert.ok(ui.includes('tests/protected-services-panel.interaction.test.tsx'));
  assert.ok(ui.includes('tests/system-dashboard.interaction.test.tsx'));
  const unsafe = planChangedChecks(['apps/admin/unknown.config.ts'], deps);
  assert.ok(unsafe.review.some((text) => text.includes('Explicit impact review')));
});

test('deleted UI examples do not send nonexistent paths to format or lint', () => {
  const deletedPaths = [
    'apps/admin/src/app/mail/page.tsx',
    'apps/admin/src/components/pricing-plans.tsx',
    'apps/admin/src/app/users/data.json',
    'apps/admin/public/feature-1-light.png',
  ];
  const plan = planChangedChecks(deletedPaths, {}, { deletedPaths, includeAdminLint: true });
  assert.deepEqual(plan.review, [
    'Deleted UI asset needs browser usage review: apps/admin/public/feature-1-light.png',
  ]);
  assert.equal(command(plan, 'changed-file format'), undefined);
  assert.equal(command(plan, 'admin changed-file lint'), undefined);
  assert.ok(command(plan, 'admin incremental typecheck'));
  assert.ok(command(plan, 'node tests').argv.includes('tests/quality/admin-preservation.test.mjs'));
  assert.ok(
    command(plan, 'ui tests').argv.includes('tests/management-navigation.interaction.test.tsx'),
  );
});

test('deleted shared UI component and JSON fixture skip unrelated navigation UI', () => {
  for (const file of [
    'apps/admin/src/components/example-card.tsx',
    'apps/admin/src/app/examples/data.json',
  ]) {
    const plan = planChangedChecks([file], {}, { deletedPaths: [file] });
    assert.deepEqual(plan.review, []);
    assert.ok(command(plan, 'admin incremental typecheck'));
    assert.ok(
      command(plan, 'node tests').argv.includes('tests/quality/admin-preservation.test.mjs'),
    );
    assert.equal(command(plan, 'ui tests'), undefined);
    assert.equal(command(plan, 'changed-file format'), undefined);
  }
});

test('deleted route module still requires targeted navigation regression', () => {
  const file = 'apps/admin/src/app/examples/page.tsx';
  const plan = planChangedChecks([file], {}, { deletedPaths: [file] });
  assert.ok(command(plan, 'admin incremental typecheck'));
  assert.ok(
    command(plan, 'ui tests').argv.includes('tests/management-navigation.interaction.test.tsx'),
  );
  assert.deepEqual(plan.review, []);
});

test('modified UI stylesheet cannot be certified by formatting alone', () => {
  for (const file of [
    'apps/admin/src/App.css',
    'apps/admin/src/index.css',
    'apps/admin/src/components/theme-customizer/circular-transition.css',
  ]) {
    const plan = planChangedChecks([file], deps);
    assert.ok(plan.review.some((reason) => reason.includes('browser layout impact review')));
    assert.ok(command(plan, 'changed-file format').argv.includes(file));
    assert.equal(command(plan, 'ui tests'), undefined);
    assert.equal(command(plan, 'admin incremental typecheck'), undefined);
  }
});

test('updated or removed admin media cannot silently pass as formatting-only', () => {
  for (const file of [
    'apps/admin/public/site-logo.svg',
    'apps/admin/src/assets/hero.webp',
    'apps/admin/src/app/projects/help.png',
  ]) {
    const changed = planChangedChecks([file]);
    assert.ok(changed.review.some((reason) => reason.includes('browser impact review')));
    assert.equal(command(changed, 'admin incremental typecheck'), undefined);
    assert.equal(command(changed, 'ui tests'), undefined);
    const removed = planChangedChecks([file], {}, { deletedPaths: [file] });
    assert.ok(removed.review.some((reason) => reason.includes('browser usage review')));
    assert.equal(command(removed, 'changed-file format'), undefined);
  }
});

test('deleted styles fail closed without assuming TypeScript checks CSS imports', () => {
  const file = 'apps/admin/src/app/examples/page.css';
  const plan = planChangedChecks([file], {}, { deletedPaths: [file] });
  assert.ok(plan.review.some((reason) => reason.includes('bundle impact review')));
  assert.equal(command(plan, 'ui tests'), undefined);
});

test('deleted privileged source remains blocked for explicit review', () => {
  const deletedPaths = ['src/modules/host/termux-service-admin.ts'];
  const plan = planChangedChecks(deletedPaths, {}, { deletedPaths });
  assert.ok(plan.review.some((reason) => reason.includes('Deletion needs explicit impact review')));
});

test('reviewed server adapters require strict root and admin types and isolated HTTP tests', () => {
  const mappings = [
    ['dashboard-telemetry-api.ts', 'monitoring-api.test.mjs'],
    ['observability-api.ts', 'monitoring-api.test.mjs'],
    ['internet-connectivity-api.ts', 'monitoring-api.test.mjs'],
    ['site-fleet-api.ts', 'hosting-network-api.test.mjs'],
    ['network-access-api.ts', 'hosting-network-api.test.mjs'],
    ['node-project-api.ts', 'traffic-hosting-api.test.mjs'],
    ['node-project-read-route.ts', 'traffic-hosting-api.test.mjs'],
    ['node-github-preview.ts', 'node-github-source.test.mjs'],
    ['node-backup-action.ts', 'node-backup-export.test.mjs'],
    ['termux-admin-read.ts', 'node-backup-export.test.mjs'],
    ['node-sqlite-api.ts', 'node-sqlite-studio.test.mjs'],
    ['termux-admin-action.ts', 'termux-admin-api.test.mjs'],
    ['termux-admin-api.ts', 'termux-admin-api.test.mjs'],
    ['panel-auth-api.ts', 'panel-auth-plugin.test.mjs'],
  ];
  for (const [file, suite] of mappings) {
    const plan = planChangedChecks(['apps/admin/plugins/' + file]);
    assert.deepEqual(plan.review, []);
    assert.ok(command(plan, 'root incremental typecheck'));
    assert.ok(command(plan, 'admin incremental typecheck'));
    assert.ok(command(plan, 'structure'));
    assert.ok(command(plan, 'boundaries'));
    assert.deepEqual(
      command(plan, 'node tests').argv.slice(2),
      file === 'site-fleet-api.ts'
        ? [
            'tests/quality/hosting-network-api.test.mjs',
            'tests/quality/traffic-hosting-api.test.mjs',
          ]
        : ['node-project-api.ts', 'node-project-read-route.ts'].includes(file)
          ? [
              'tests/quality/node-sqlite-studio.test.mjs',
              'tests/quality/traffic-hosting-api.test.mjs',
            ]
          : ['tests/quality/' + suite],
    );
  }
  const unknown = planChangedChecks(['apps/admin/plugins/unknown-api.ts']);
  assert.ok(unknown.review.some((reason) => reason.includes('Explicit impact review')));
});

test('Node workspace edits require budgets and shared test helpers map to consumers', () => {
  const view = 'apps/admin/src/app/projects/views/node-workspace.tsx';
  const helper = 'apps/admin/tests/helpers/node-project-workflow-harness.tsx';
  const consumer = 'apps/admin/tests/node-projects.interaction.test.tsx';
  const dependencies = { [consumer]: [view, helper] };
  assert.equal(needsChangedTestDependencies([helper]), true);
  const result = planChangedChecks([view, helper], dependencies, { includeAdminLint: true });
  assert.deepEqual(result.review, []);
  assert.ok(command(result, 'node tests').argv.includes('tests/quality/code-budgets.test.mjs'));
  assert.ok(command(result, 'ui tests').argv.includes('tests/node-projects.interaction.test.tsx'));
  const lint = command(result, 'admin changed-file lint');
  assert.ok(lint.argv.includes('tests/helpers/node-project-workflow-harness.tsx'));
});

test('bundled Local Agent and its exact installer paths require native qualification', () => {
  const plan = planChangedChecks([
    'native/local-agent/linux_agent/agent.py',
    'native/local-agent/pair.py',
    'native/local-agent/LICENSE',
    'install.sh',
    'ops/termux/cold-bootstrap-standalone.mjs',
  ]);
  assert.deepEqual(plan.review, []);
  const checks = command(plan, 'node tests').argv;
  assert.ok(checks.includes('tests/quality/local-agent-native.test.mjs'));
  assert.ok(checks.includes('tests/quality/standalone-installer.test.mjs'));
  assert.ok(command(plan, 'structure'));
  const unknown = planChangedChecks(['native/local-agent/unknown-executable.sh']);
  assert.ok(unknown.review.length);
});

test('local administrator gateway declaration requires exact runtime and type checks', () => {
  const plan = planChangedChecks(['src/modules/host/lan-control.d.mts']);
  assert.deepEqual(plan.review, []);
  assert.ok(command(plan, 'root incremental typecheck'));
  assert.ok(command(plan, 'admin incremental typecheck'));
  assert.ok(command(plan, 'boundaries'));
  assert.ok(command(plan, 'structure'));
  assert.deepEqual(command(plan, 'node tests').argv.slice(2), [
    'tests/quality/lan-gateway.test.mjs',
    'tests/quality/panel-auth-plugin.test.mjs',
  ]);
});

test('reviewed remote panel pilot maps to exact startup integration QA; unknown adapters still need review', () => {
  const admitted = planChangedChecks(['apps/admin/plugins/remote-panel-pilot.ts'], {});
  assert.deepEqual(admitted.review, []);
  assert.ok(
    command(admitted, 'node tests')?.argv.some((item) =>
      item.endsWith('/remote-panel-pilot-integration.test.mjs'),
    ),
  );
  const unknown = planChangedChecks(['apps/admin/plugins/unmapped-panel-pilot-neighbor.ts'], {});
  assert.ok(unknown.review.some((item) => item.includes('Explicit impact review required')));
});

test('root shared HTTP fixtures require a dependency scan and all actual quality test consumers', () => {
  const helper = 'tests/quality/python-project-http-fixture.mjs';
  const main = 'tests/quality/python-project-http.test.mjs';
  const artifact = 'tests/quality/python-project-http-artifact.test.mjs';
  const unrelated = 'tests/quality/unrelated.test.mjs';
  const dependencies = { [main]: [helper], [artifact]: [helper], [unrelated]: [] };
  assert.equal(needsChangedTestDependencies([helper]), true);
  const plan = planChangedChecks([helper], dependencies);
  assert.deepEqual(plan.review, []);
  assert.ok(command(plan, 'structure'));
  const args = command(plan, 'node tests').argv;
  assert.ok(args.includes(main));
  assert.ok(args.includes(artifact));
  assert.ok(!args.includes(unrelated));
  assert.ok(command(plan, 'root changed-file lint').argv.includes(helper));
  assert.ok(
    planChangedChecks([helper], {}).review.some((reason) =>
      reason.includes('No known test dependency'),
    ),
  );
  assert.ok(
    planChangedChecks([helper], dependencies, { deletedPaths: [helper] }).review.some((reason) =>
      reason.includes('Deletion needs explicit impact review'),
    ),
  );
  assert.ok(
    planChangedChecks(['tests/quality/unknown.mjs'], dependencies).review.some((reason) =>
      reason.includes('Explicit impact review'),
    ),
  );
});
