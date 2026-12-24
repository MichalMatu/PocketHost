import test from 'node:test';
import assert from 'node:assert/strict';
import { planChangedChecks } from '../../scripts/dev/changed-checks-policy.mjs';
import { resolveTermuxCheckCommand } from '../../scripts/dev/termux-check-command.mjs';
import {
  prepareChangedVerification,
  runChangedVerification,
  runScopedCheck,
  selectApprovedVerification,
  focusApprovedTests,
  compactCheckFailure,
  isExactCleanCheckout,
} from '../../scripts/dev/verify-changed-policy.mjs';

const deps = {
  'apps/admin/tests/screen.interaction.test.tsx': [
    'apps/admin/tests/screen.interaction.test.tsx',
    'apps/admin/src/app/screen/page.tsx',
  ],
};

function makePlan(changed, review = null) {
  const plan = planChangedChecks(changed, deps);
  return { ...plan, head: 'a'.repeat(40), review: review ?? plan.review };
}

test('manual QA requires exact explicit scope, never expands to every planned check', () => {
  const planned = prepareChangedVerification(
    makePlan(['apps/admin/src/app/screen/page.tsx']),
  ).checks;
  assert.deepEqual(
    selectApprovedVerification(planned, 'ui').map((item) => item.label),
    ['ui tests'],
  );
  assert.deepEqual(
    selectApprovedVerification(planned, 'format,ui').map((item) => item.label),
    ['changed-file format', 'ui tests'],
  );
  for (const bad of ['', 'all', 'ui,ui', 'ui,node', 'syntax', 'admin-lint']) {
    assert.throws(() => selectApprovedVerification(planned, bad));
  }
});

test('cheap format runs before expensive TypeScript and UI checks', () => {
  const check = prepareChangedVerification(makePlan(['apps/admin/src/app/screen/page.tsx']));
  assert.deepEqual(check.review, []);
  assert.deepEqual(
    check.checks.map((x) => x.label),
    ['changed-file format', 'admin incremental typecheck', 'ui tests'],
  );
});

test('new JavaScript scripts are syntax-checked before other gates', () => {
  const check = prepareChangedVerification(makePlan(['scripts/dev/verify-changed.mjs']));
  assert.equal(check.checks[0].label, 'syntax: scripts/dev/verify-changed.mjs');
  assert.ok(check.checks.some((x) => x.argv.includes('tests/quality/dev-verify-changed.test.mjs')));
});

test('a changed interaction test runs itself but does not trigger a full UI suite', () => {
  const check = prepareChangedVerification(
    makePlan(['apps/admin/tests/screen.interaction.test.tsx']),
  );
  assert.deepEqual(
    check.checks.map((x) => x.label),
    ['changed-file format', 'ui tests'],
  );
  assert.deepEqual(check.checks[1].argv.slice(-1), ['tests/screen.interaction.test.tsx']);
});

test('unknown package/config changes fail closed, before running commands', () => {
  const plan = makePlan(['apps/admin/src/app/screen/page.tsx', 'package.json']);
  const prepared = prepareChangedVerification(plan);
  assert.ok(prepared.review.some((x) => x.includes('package.json')));
  assert.deepEqual(prepared.checks, []);
});

test('admin asset review blocks execution even alongside a mapped UI test', () => {
  const plan = makePlan([
    'apps/admin/public/site-logo.svg',
    'apps/admin/tests/screen.interaction.test.tsx',
  ]);
  const prepared = prepareChangedVerification(plan);
  assert.ok(prepared.review.some((reason) => reason.includes('browser impact review')));
  assert.deepEqual(prepared.checks, []);
});

test('reviewed index CSS requires regressions and keeps separate visual acceptance', () => {
  const css = 'apps/admin/src/index.css';
  const plan = makePlan([css]);
  assert.ok(prepareChangedVerification(plan).review.length);
  const prepared = prepareChangedVerification(plan, { reviewedCss: true });
  assert.deepEqual(prepared.review, []);
  assert.equal(prepared.visualReviewRequired, true);
  assert.ok(
    prepared.checks.some((check) => check.argv.includes('tests/appearance.interaction.test.tsx')),
  );
  assert.ok(
    prepared.checks.some((check) =>
      check.argv.includes('tests/tablet-sidebar-breakpoint.interaction.test.tsx'),
    ),
  );
  assert.throws(() => selectApprovedVerification(prepared.checks, 'format', prepared));
  assert.equal(
    selectApprovedVerification(prepared.checks, 'format,admin-types,ui', prepared).length,
    3,
  );
  const mixed = prepareChangedVerification(makePlan([css, 'package.json']), { reviewedCss: true });
  assert.ok(mixed.review.some((reason) => reason.includes('package.json')));
  assert.deepEqual(mixed.checks, []);
  const other = prepareChangedVerification(makePlan(['apps/admin/src/App.css']), {
    reviewedCss: true,
  });
  assert.ok(other.review.length);
  assert.deepEqual(other.checks, []);
  const deleted = planChangedChecks([css], {}, { deletedPaths: [css] });
  assert.ok(
    prepareChangedVerification({ ...deleted, head: 'a'.repeat(40) }, { reviewedCss: true }).review
      .length,
  );
});

test('invalid or unrecognized check specifications cannot execute', () => {
  const plan = makePlan([]);
  plan.commands = [{ label: 'deploy', cwd: '.', argv: ['node', '-e', 'foo'] }];
  const prepared = prepareChangedVerification(plan);
  assert.ok(prepared.review.length);
  assert.deepEqual(prepared.checks, []);
});

test('manual QA gathers cheap errors without running expensive suites', () => {
  const invoked = [];
  const steps = [
    { label: 'changed-file format' },
    { label: 'docs' },
    { label: 'admin incremental typecheck' },
    { label: 'ui tests' },
  ];
  const result = runChangedVerification(steps, (step) => {
    invoked.push(step.label);
    return { ok: false, code: 2, elapsedMs: 7, error: 'format or docs error' };
  });
  assert.equal(result.status, 'FAIL');
  assert.deepEqual(result.failedChecks, ['changed-file format', 'docs']);
  assert.deepEqual(invoked, ['changed-file format', 'docs']);
  assert.deepEqual(
    result.checks.map((x) => x.status),
    ['FAIL', 'FAIL', 'SKIPPED', 'SKIPPED'],
  );
});

test('successful focused checks produce one readable PASS receipt', () => {
  const plan = prepareChangedVerification(
    makePlan(['apps/admin/tests/screen.interaction.test.tsx']),
  );
  const result = runChangedVerification(plan.checks, () => ({ ok: true, code: 0, elapsedMs: 5 }));
  assert.equal(result.status, 'PASS');
  assert.equal(result.checks.length, 2);
  assert.ok(result.checks.every((x) => x.status === 'PASS'));
});

test('exact-source QA requires the same clean Git HEAD before and after checks', () => {
  const sha = 'a'.repeat(40);
  const head = { status: 0, stdout: sha + '\n' };
  const clean = { status: 0, stdout: '' };
  assert.equal(isExactCleanCheckout(head, clean, sha), true);
  assert.equal(isExactCleanCheckout({ ...head, stdout: 'b'.repeat(40) }, clean, sha), false);
  assert.equal(isExactCleanCheckout(head, { status: 0, stdout: ' M src/file.ts\n' }, sha), false);
  assert.equal(isExactCleanCheckout({ status: 1, stdout: sha }, clean, sha), false);
  assert.equal(isExactCleanCheckout(head, { status: 1, stdout: '' }, sha), false);
  assert.equal(isExactCleanCheckout(head, clean, 'not-a-full-sha'), false);
});

test('empty diff never introduces a full-suite fallback', () => {
  const prepared = prepareChangedVerification(makePlan([]));
  assert.deepEqual(prepared.checks, []);
  assert.deepEqual(prepared.review, []);
});

test('Termux QA maps pinned check commands to node instead of absent /usr/bin/env', () => {
  const root = '/tmp/fake-checkout';
  const checks = prepareChangedVerification(
    makePlan(['apps/admin/src/app/screen/page.tsx']),
  ).checks;
  // Use the pure negative path without needing a dependency install here.
  assert.throws(
    () =>
      resolveTermuxCheckCommand(
        { label: 'unknown command', cwd: '.', argv: ['npm', 'exec', '--no', '--', 'unknown'] },
        root,
        '/data/data/com.termux/files/usr/bin/node',
        'android',
      ),
    /Unsupported npm QA command/,
  );
  assert.deepEqual(
    resolveTermuxCheckCommand(
      { label: 'structure', cwd: '.', argv: ['node', 'scripts/quality/check-structure.mjs'] },
      root,
      '/data/data/com.termux/files/usr/bin/node',
      'android',
    ),
    {
      file: '/data/data/com.termux/files/usr/bin/node',
      args: ['scripts/quality/check-structure.mjs'],
    },
  );
  assert.ok(checks.some((item) => item.label === 'admin incremental typecheck'));
});

test('UI QA receipt preserves failing test identity instead of trailing HTML dump', () => {
  const stdout =
    ' FAIL  tests/site-fleet.interaction.test.tsx > editor > saves revisions\n' +
    ' Test Files 1 failed | 8 passed (9)\n Tests 1 failed | 58 passed (59)\n';
  const stderr =
    'TestingLibraryElementError: Unable to find the Save button\n' +
    '<div class="page">' +
    '<svg></svg>'.repeat(2500) +
    '</div>';
  const message = compactCheckFailure(stdout, stderr, '');
  assert.match(message, /FAIL\s{2}tests\/site-fleet\.interaction\.test\.tsx/);
  assert.match(message, /Test Files 1 failed/);
  assert.match(message, /TestingLibraryElementError/);
  assert.ok(message.length <= 1800);
  assert.ok(!message.includes('<svg>'));
});

test('QA receipts preserve compact TypeError, arrow cause and timeout detail without a raw DOM dump', () => {
  const message = compactCheckFailure(
    '× loads source\n→ controller.setArtifactReview is not a function\n' +
      'TypeError: controller.setArtifactReview is not a function\nTest timed out in 12000ms.\nTests 2 failed',
    '<div>' + '<svg></svg>'.repeat(2500) + '</div>',
    '',
  );
  assert.match(message, /TypeError: controller\.setArtifactReview/);
  assert.match(message, /Test timed out in 12000ms/);
  assert.ok(message.length <= 1800);
  assert.ok(!message.includes('<svg>'));
});

test('QA receipts retain generic compiler failures without Vitest markers', () => {
  const message = compactCheckFailure('', 'src/file.ts(4,2): error TS1294: unsupported syntax', '');
  assert.match(message, /TS1294/);
});

test('QA diagnostic includes ESLint file and location before the total', () => {
  const stderr =
    '/repo/scripts/dev/verify-changed-policy.mjs\n' +
    '  164:8  error  Unexpected variable  no-unused-vars\n' +
    '✖ 1 problem (1 error, 0 warnings)';
  const message = compactCheckFailure('', stderr, '');
  assert.match(message, /verify-changed-policy\.mjs/);
  assert.match(message, /164:8\s+error/);
  assert.ok(message.length <= 1800);
});

test('UI failure diagnostics retain all failed cases after many suite headings', () => {
  const stdout = [
    ...Array.from({ length: 9 }, (_, index) => '❯ tests/suite-' + index + '.interaction.test.tsx'),
    ...Array.from({ length: 6 }, (_, index) => '× failed case ' + index),
    'Tests 6 failed | 59 passed (65)',
  ].join('\n');
  const message = compactCheckFailure(stdout, 'AssertionError: expected call count', '');
  assert.match(message, /failed case 5/);
  assert.match(message, /Tests 6 failed/);
  assert.ok(message.length <= 1800);
});

test('reviewed unused App.css deletion is narrowly admitted without relaxing other review gates', () => {
  const file = 'apps/admin/src/App.css';
  const deletedPaths = [file];
  const plan = {
    ...planChangedChecks([file], {}, { deletedPaths }),
    deletedPaths,
    head: 'a'.repeat(40),
  };
  assert.ok(prepareChangedVerification(plan).review.length);
  const options = { reviewedTemplateDeletion: true };
  const prepared = prepareChangedVerification(plan, options);
  assert.deepEqual(prepared.review, []);
  assert.equal(prepared.visualReviewRequired, true);
  assert.equal(prepared.templateBundleReviewRequired, true);
  assert.deepEqual(
    prepared.checks.map((x) => x.label),
    ['admin incremental typecheck', 'node tests', 'ui tests'],
  );
  assert.throws(() => selectApprovedVerification(prepared.checks, 'admin-types,ui', prepared));
  assert.equal(
    selectApprovedVerification(prepared.checks, 'admin-types,node,ui', prepared).length,
    3,
  );
  for (const bad of [
    makePlan([file]),
    { ...plan, deletedPaths: [] },
    { ...plan, changed: [file, 'package.json'] },
    { ...plan, review: [...plan.review, 'unrelated review'] },
    { ...plan, deletedPaths: [file, 'apps/admin/src/index.css'] },
  ]) {
    const blocked = prepareChangedVerification(bad, options);
    assert.ok(blocked.review.length);
    assert.deepEqual(blocked.checks, []);
  }
});

test('reviewed transition deletion admits only the exact unused CSS and hook pair', () => {
  const css = 'apps/admin/src/components/theme-customizer/circular-transition.css';
  const hook = 'apps/admin/src/hooks/use-circular-transition.ts';
  const deletedPaths = [css, hook];
  const plan = {
    ...planChangedChecks(deletedPaths, {}, { deletedPaths }),
    deletedPaths,
    head: 'a'.repeat(40),
  };
  assert.ok(prepareChangedVerification(plan).review.length);
  const options = { reviewedTransitionDeletion: true };
  const prepared = prepareChangedVerification(plan, options);
  assert.deepEqual(prepared.review, []);
  assert.equal(prepared.visualReviewRequired, true);
  assert.equal(prepared.templateBundleReviewRequired, true);
  assert.throws(() => selectApprovedVerification(prepared.checks, 'admin-types,ui', prepared));
  assert.equal(
    selectApprovedVerification(prepared.checks, 'admin-types,node,ui', prepared).length,
    3,
  );
  for (const bad of [
    makePlan([css, hook]),
    { ...plan, deletedPaths: [css] },
    { ...plan, changed: [css, hook, 'package.json'] },
    { ...plan, review: [...plan.review, 'unrelated review'] },
    { ...plan, changed: [css, css], deletedPaths: [css, css] },
  ]) {
    const blocked = prepareChangedVerification(bad, options);
    assert.ok(blocked.review.length);
    assert.deepEqual(blocked.checks, []);
  }
  for (const mixed of [{ reviewedCss: true }, { reviewedTemplateDeletion: true }]) {
    const blocked = prepareChangedVerification(plan, { ...options, ...mixed });
    assert.ok(blocked.review.length);
    assert.deepEqual(blocked.checks, []);
  }
});

test('UI batching preserves every approved file and refuses partial success', () => {
  const files = Array.from({ length: 12 }, (_, i) => 'tests/suite-' + i + '.test.tsx');
  const check = {
    label: 'ui tests',
    cwd: 'apps/admin',
    argv: ['npm', 'run', 'test:ui', '--', ...files],
  };
  const calls = [];
  const pass = runChangedVerification([check], (item) =>
    runScopedCheck(item, (batch) => {
      calls.push(batch.argv.slice(4));
      return { ok: true, code: 0, elapsedMs: 1 };
    }),
  );
  assert.deepEqual(
    calls.map((batch) => batch.length),
    [5, 5, 2],
  );
  assert.deepEqual(calls.flat(), files);
  assert.equal(pass.status, 'PASS');
  assert.deepEqual(
    pass.checks[0].batches.flatMap((batch) => batch.files),
    files,
  );
  let attempts = 0;
  const fail = runChangedVerification([check], (item) =>
    runScopedCheck(item, () => {
      attempts++;
      return attempts === 1
        ? { ok: true, code: 0, elapsedMs: 1 }
        : { ok: false, code: 143, elapsedMs: 300000, error: 'timeout' };
    }),
  );
  assert.equal(attempts, 2);
  assert.equal(fail.status, 'FAIL');
  assert.deepEqual(
    fail.checks[0].batches.map((batch) => batch.status),
    ['PASS', 'FAIL', 'SKIPPED'],
  );
  assert.deepEqual(
    fail.checks[0].batches.flatMap((batch) => batch.files),
    files,
  );
  assert.throws(() => runScopedCheck({ ...check, argv: check.argv.slice(0, 4) }, () => {}));
  assert.throws(() => runScopedCheck({ ...check, argv: [...check.argv, files[0]] }, () => {}));
});

test('reviewed retired Hosting deletion admits only the audited pair and baseline', () => {
  const page = 'apps/admin/src/app/hosting/page.tsx';
  const hook = 'apps/admin/src/lib/use-hosting-inventory.ts';
  const deletedPaths = [page, hook];
  const changed = [...deletedPaths, 'apps/admin/tests/hosting-selection.interaction.test.tsx'];
  const plan = {
    ...planChangedChecks(changed, {}, { deletedPaths }),
    deletedPaths,
    base: '0cd15b93628586d63e4e32336288f6919f366c99',
    head: 'a'.repeat(40),
  };
  assert.ok(prepareChangedVerification(plan).review.length);
  const options = { reviewedHostingDeletion: true };
  const admitted = prepareChangedVerification(plan, options);
  assert.deepEqual(admitted.review, []);
  assert.equal(admitted.hostingDeletionReviewed, true);
  assert.throws(() => selectApprovedVerification(admitted.checks, 'admin-types,ui', admitted));
  assert.equal(
    selectApprovedVerification(admitted.checks, 'format,admin-types,node,ui', admitted).length,
    4,
  );
  for (const bad of [
    { ...plan, base: 'b'.repeat(40) },
    { ...plan, deletedPaths: [hook] },
    { ...plan, deletedPaths: [...deletedPaths, 'apps/admin/src/index.css'] },
    { ...plan, review: [...plan.review, 'unrelated review'] },
    { ...plan, commands: [] },
  ]) {
    const blocked = prepareChangedVerification(bad, options);
    assert.ok(blocked.review.length);
    assert.deepEqual(blocked.checks, []);
  }
  assert.ok(prepareChangedVerification(plan, { ...options, reviewedCss: true }).review.length);
});

test('focused QA runs only named mapped files and records deferred coverage', () => {
  const ui = 'apps/admin/tests/screen.interaction.test.tsx';
  const node = 'tests/quality/dev-verify-changed.test.mjs';
  const checks = [
    { label: 'changed-file format', cwd: '.', argv: ['node', 'format'] },
    {
      label: 'node tests',
      cwd: '.',
      argv: ['node', '--test', node, 'tests/quality/other.test.mjs'],
    },
    {
      label: 'ui tests',
      cwd: 'apps/admin',
      argv: ['npm', 'run', 'test:ui', '--', ui.slice(11), 'tests/other.test.tsx'],
    },
  ];
  const result = focusApprovedTests(checks, [node, ui], [ui, node]);
  assert.deepEqual(result.selectedFiles, [node, ui]);
  assert.deepEqual(result.deferredFiles, [
    'tests/quality/other.test.mjs',
    'apps/admin/tests/other.test.tsx',
  ]);
  assert.deepEqual(result.checks[1].argv, ['node', '--test', node]);
  assert.deepEqual(result.checks[2].argv, ['npm', 'run', 'test:ui', '--', ui.slice(11)]);
  assert.equal(checks[1].argv.length, 4);
  for (const bad of [[], [ui], [node, ui, ui], [node, 'apps/admin/tests/*.test.tsx']]) {
    assert.throws(() => focusApprovedTests(checks, bad, []));
  }
  assert.throws(() => focusApprovedTests(checks, [node, ui], ['tests/quality/other.test.mjs']));
  assert.throws(() => focusApprovedTests(checks, [node, ui], [], { visualReviewRequired: true }));
});

test('reviewed Demo deletion is exact, retains full mapped regression and refuses unrelated deletions', () => {
  const deletedPaths = [
    'apps/admin/plugins/owned-demo-api.ts',
    'apps/admin/src/app/owned-site/page.tsx',
    'apps/admin/src/lib/owned-project-schema.ts',
    'apps/admin/src/lib/owned-site-schema.ts',
    'apps/admin/tests/managed-api-contract.interaction.test.tsx',
    'apps/admin/tests/owned-project.interaction.test.tsx',
    'apps/admin/tests/owned-site-a11y.interaction.test.tsx',
    'src/modules/host/owned-site-host.ts',
    'src/modules/host/owned-site-server.mjs',
    'src/modules/runtime/owned-site-runtime.ts',
    'src/shared/owned-site.ts',
    'tests/quality/owned-site-host.test.mjs',
    'tests/quality/owned-site-runtime.test.mjs',
  ];
  const changed = [
    ...deletedPaths,
    'apps/admin/src/config/routes.tsx',
    'apps/admin/vite.config.ts',
    'src/modules/host/lan-gateway.mjs',
    'tests/quality/owned-site-api-contract.test.mjs',
    'apps/admin/tests/compact-management-layout.interaction.test.tsx',
  ];
  const plan = {
    ...planChangedChecks(changed, {}, { deletedPaths }),
    deletedPaths,
    base: 'ea4cb354952f24c325beef5b31a3805bd73eaa33',
    head: 'a'.repeat(40),
  };
  assert.ok(prepareChangedVerification(plan).review.length);
  const options = { reviewedDemoDeletion: true };
  const reviewed = prepareChangedVerification(plan, options);
  assert.deepEqual(reviewed.review, []);
  assert.equal(reviewed.demoDeletionReviewed, true);
  assert.ok(reviewed.checks.some((check) => check.label === 'root incremental typecheck'));
  assert.ok(!reviewed.checks.some((check) => deletedPaths.includes(check.argv.at(-1))));
  assert.throws(() => selectApprovedVerification(reviewed.checks, 'node,ui', reviewed));
  assert.doesNotThrow(() =>
    selectApprovedVerification(
      reviewed.checks,
      'format,structure,boundaries,root-types,admin-types,node,ui',
      reviewed,
    ),
  );
  for (const invalid of [
    { ...plan, base: 'b'.repeat(40) },
    { ...plan, deletedPaths: deletedPaths.slice(1) },
    { ...plan, review: [...plan.review, 'unrelated review'] },
    { ...plan, deletedPaths: [...deletedPaths, 'apps/admin/src/app/sites/page.tsx'] },
  ])
    assert.ok(prepareChangedVerification(invalid, options).review.length);
});

test('Node batching keeps the complete approved suite ordered and never reports partial success', () => {
  const files = Array.from({ length: 8 }, (_, i) => 'tests/quality/suite-' + i + '.test.mjs');
  const check = { label: 'node tests', cwd: '.', argv: ['node', '--test', ...files] };
  const calls = [];
  const pass = runChangedVerification([check], (item) =>
    runScopedCheck(item, (batch) => {
      assert.deepEqual(batch.argv.slice(0, 2), ['node', '--test']);
      calls.push(batch.argv.slice(2));
      return { ok: true, code: 0, elapsedMs: 2 };
    }),
  );
  assert.deepEqual(
    calls.map((batch) => batch.length),
    [3, 3, 2],
  );
  assert.deepEqual(calls.flat(), files);
  assert.equal(pass.status, 'PASS');
  assert.equal(pass.checks[0].elapsedMs, 6);
  assert.deepEqual(
    pass.checks[0].batches.flatMap((batch) => batch.files),
    files,
  );
  let attempts = 0;
  const fail = runChangedVerification([check], (item) =>
    runScopedCheck(item, () => {
      attempts++;
      return attempts === 1
        ? { ok: true, code: 0 }
        : { ok: false, code: 124, error: 'resource limit' };
    }),
  );
  assert.equal(attempts, 2);
  assert.equal(fail.status, 'FAIL');
  assert.equal(fail.checks[0].code, 124);
  assert.deepEqual(
    fail.checks[0].batches.map((batch) => batch.status),
    ['PASS', 'FAIL', 'SKIPPED'],
  );
  assert.deepEqual(
    fail.checks[0].batches.flatMap((batch) => batch.files),
    files,
  );
  assert.throws(() => runScopedCheck({ ...check, argv: ['node', '--test'] }, () => {}));
  assert.throws(() => runScopedCheck({ ...check, argv: [...check.argv, files[0]] }, () => {}));
  assert.throws(() =>
    runScopedCheck(
      { ...check, argv: ['node', '--test', 'tests/quality/../unreviewed.test.mjs'] },
      () => {},
    ),
  );
});
