import { fixtureOld, fixtureNew, consumers } from './reviewed-python-fixture-move.mjs';

/**
 * Pure orchestration for the Samsung-only PocketHost changed-source checks.
 * The existing changed-checks-policy.mjs remains the single dependency mapper.
 */
const priority = new Map([
  // Cheap failures first; no multi-minute UI suite before formatting.
  ['changed-file format', 0],
  ['structure', 1],
  ['boundaries', 1],
  ['docs', 1],
  ['changed markdown lint', 1],
  ['root changed-file lint', 1],
  ['admin changed-file lint', 1],
  ['root incremental typecheck', 2],
  ['admin incremental typecheck', 2],
  ['node tests', 3],
  ['ui tests', 3],
]);

const reviewedCssPath = 'apps/admin/src/index.css';
const cssReviewReason = 'Stylesheet change needs browser layout impact review: ' + reviewedCssPath;
const cssUiTests = [
  'tests/appearance.interaction.test.tsx',
  'tests/compact-management-layout.interaction.test.tsx',
  'tests/tablet-sidebar-breakpoint.interaction.test.tsx',
];

const templateCssPath = 'apps/admin/src/App.css';
const templateDeletionReason = 'Deletion needs explicit impact review: ' + templateCssPath;
const transitionPaths = [
  'apps/admin/src/components/theme-customizer/circular-transition.css',
  'apps/admin/src/hooks/use-circular-transition.ts',
];
const transitionReasons = [
  'Deleted UI stylesheet needs bundle impact review: ' + transitionPaths[0],
  'Deletion needs explicit impact review: ' + transitionPaths[1],
];

// Owner-approved 3 December cleanup, tied to the audited baseline and exact pair.
const hostingDeletionBase = '0cd15b93628586d63e4e32336288f6919f366c99';
const hostingDeletionPaths = [
  'apps/admin/src/app/hosting/page.tsx',
  'apps/admin/src/lib/use-hosting-inventory.ts',
];
const hostingDeletionReason = 'Deletion needs explicit impact review: ' + hostingDeletionPaths[1];

// Owner-approved Demo removal: exact source baseline and complete deletion set.
const demoDeletionBase = 'ea4cb354952f24c325beef5b31a3805bd73eaa33';
const demoDeletionPaths = [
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
const demoDeletionReasons = demoDeletionPaths
  .filter((file) => !file.startsWith('apps/admin/src/app/'))
  .map((file) => 'Deletion needs explicit impact review: ' + file);
const demoDeletionRequiredChanges = [
  'apps/admin/src/config/routes.tsx',
  'apps/admin/vite.config.ts',
  'src/modules/host/lan-gateway.mjs',
  'tests/quality/owned-site-api-contract.test.mjs',
];

function exactSet(actual, expected) {
  return (
    Array.isArray(actual) &&
    actual.length === expected.length &&
    expected.every((value) => actual.includes(value))
  );
}

export function prepareChangedVerification(
  plan,
  {
    reviewedCss = false,
    reviewedTemplateDeletion = false,
    reviewedTransitionDeletion = false,
    reviewedHostingDeletion = false,
    reviewedDemoDeletion = false,
    reviewedPythonFixtureMove = false,
    pythonFixtureMoveVerified = false,
  } = {},
) {
  if (
    !plan ||
    !Array.isArray(plan.changed) ||
    !Array.isArray(plan.commands) ||
    !Array.isArray(plan.review) ||
    typeof plan.head !== 'string'
  ) {
    throw new Error('Invalid changed-checks plan');
  }
  const cssEligible =
    reviewedCss === true &&
    plan.changed.includes(reviewedCssPath) &&
    plan.review.includes(cssReviewReason);
  const reasons = plan.review.filter((reason) => !(cssEligible && reason === cssReviewReason));
  if (reviewedCss && !cssEligible) reasons.push('CSS review does not match the changed stylesheet');
  // Explicit manual admission for exactly the reviewed unused Vite template.
  // This does not certify bundle equivalence or authorize any other deletion.
  const templateEligible =
    reviewedTemplateDeletion === true &&
    !reviewedCss &&
    !reviewedTransitionDeletion &&
    plan.changed.length === 1 &&
    plan.changed[0] === templateCssPath &&
    Array.isArray(plan.deletedPaths) &&
    plan.deletedPaths.length === 1 &&
    plan.deletedPaths[0] === templateCssPath &&
    reasons.length === 1 &&
    reasons[0] === templateDeletionReason;
  if (templateEligible) reasons.pop();
  else if (reviewedTemplateDeletion) reasons.push('Template deletion review scope mismatch');
  // The detached animation stylesheet and its hook must be removed together.
  // All other path combinations and additional review reasons remain blocked.
  const transitionEligible =
    reviewedTransitionDeletion === true &&
    !reviewedCss &&
    !reviewedTemplateDeletion &&
    exactSet(plan.changed, transitionPaths) &&
    exactSet(plan.deletedPaths, transitionPaths) &&
    exactSet(reasons, transitionReasons);
  if (transitionEligible) reasons.length = 0;
  else if (reviewedTransitionDeletion) reasons.push('Transition deletion review scope mismatch');
  const hostingEligible =
    reviewedHostingDeletion === true &&
    !reviewedCss &&
    !reviewedTemplateDeletion &&
    !reviewedTransitionDeletion &&
    plan.base === hostingDeletionBase &&
    hostingDeletionPaths.every((file) => plan.changed.includes(file)) &&
    exactSet(plan.deletedPaths, hostingDeletionPaths) &&
    exactSet(reasons, [hostingDeletionReason]);
  if (hostingEligible) reasons.pop();
  else if (reviewedHostingDeletion) reasons.push('Retired Hosting deletion review scope mismatch');
  const demoEligible =
    reviewedDemoDeletion === true &&
    !reviewedCss &&
    !reviewedTemplateDeletion &&
    !reviewedTransitionDeletion &&
    !reviewedHostingDeletion &&
    plan.base === demoDeletionBase &&
    [...demoDeletionPaths, ...demoDeletionRequiredChanges].every((file) =>
      plan.changed.includes(file),
    ) &&
    exactSet(plan.deletedPaths, demoDeletionPaths) &&
    exactSet(reasons, demoDeletionReasons);
  if (demoEligible) reasons.length = 0;
  else if (reviewedDemoDeletion) reasons.push('Owned Demo deletion review scope mismatch');
  const fixtureReason = 'Deletion needs explicit impact review: ' + fixtureOld;
  const fixtureEligible =
    reviewedPythonFixtureMove === true &&
    pythonFixtureMoveVerified === true &&
    !reviewedCss &&
    !reviewedTemplateDeletion &&
    !reviewedTransitionDeletion &&
    !reviewedHostingDeletion &&
    !reviewedDemoDeletion &&
    exactSet(plan.deletedPaths, [fixtureOld]) &&
    exactSet(reasons, [fixtureReason]) &&
    [fixtureOld, fixtureNew, ...consumers].every((file) => plan.changed.includes(file));
  if (fixtureEligible) reasons.pop();
  else if (reviewedPythonFixtureMove) reasons.push('Python fixture move review scope mismatch');
  const reviewedDeletion = templateEligible || transitionEligible;
  const checks = [];
  const names = new Set();
  for (const file of plan.changed) {
    if (typeof file !== 'string') throw new Error('Invalid path in changed-checks plan');
    if (
      !plan.deletedPaths?.includes(file) &&
      /\.m?js$/.test(file) &&
      /^(?:scripts\/|src\/|tests\/)/.test(file)
    ) {
      checks.push({ label: 'syntax: ' + file, cwd: '.', argv: ['node', '--check', file] });
    }
  }
  for (const check of plan.commands) {
    if (
      !check ||
      !priority.has(check.label) ||
      !['.', 'apps/admin'].includes(check.cwd) ||
      !Array.isArray(check.argv) ||
      check.argv.length < 2 ||
      !check.argv.every((x) => typeof x === 'string' && x.length > 0 && !x.includes('\0')) ||
      !['node', 'npm'].includes(check.argv[0]) ||
      names.has(check.label)
    ) {
      reasons.push('Unrecognized or duplicate verification command');
      continue;
    }
    names.add(check.label);
    checks.push(check);
  }
  if (cssEligible && reasons.length === 0) {
    const ui = checks.find((check) => check.label === 'ui tests');
    if (ui) {
      ui.argv = [...ui.argv.slice(0, 4), ...new Set([...ui.argv.slice(4), ...cssUiTests])];
    } else {
      checks.push({
        label: 'ui tests',
        cwd: 'apps/admin',
        argv: ['npm', 'run', 'test:ui', '--', ...cssUiTests],
      });
    }
    if (!names.has('admin incremental typecheck')) {
      checks.push({
        label: 'admin incremental typecheck',
        cwd: 'apps/admin',
        argv: ['npm', 'exec', '--no', '--', 'tsc', '-b', '--pretty', 'false'],
      });
    }
    if (!names.has('changed-file format')) reasons.push('CSS formatting check missing');
  }
  if (reviewedDeletion && reasons.length === 0) {
    if (checks.length !== 0) reasons.push('Unexpected reviewed deletion check plan');
    else
      checks.push(
        {
          label: 'admin incremental typecheck',
          cwd: 'apps/admin',
          argv: ['npm', 'exec', '--no', '--', 'tsc', '-b', '--pretty', 'false'],
        },
        {
          label: 'node tests',
          cwd: '.',
          argv: ['node', '--test', 'tests/quality/admin-preservation.test.mjs'],
        },
        {
          label: 'ui tests',
          cwd: 'apps/admin',
          argv: ['npm', 'run', 'test:ui', '--', ...cssUiTests],
        },
      );
  }
  if (
    hostingEligible &&
    !['changed-file format', 'admin incremental typecheck', 'node tests', 'ui tests'].every(
      (label) => names.has(label),
    )
  )
    reasons.push('Retired Hosting deletion requires complete regression mapping');
  if (demoEligible && reasons.length === 0) {
    if (
      ![
        'changed-file format',
        'structure',
        'boundaries',
        'admin incremental typecheck',
        'node tests',
        'ui tests',
      ].every((label) => names.has(label))
    )
      reasons.push('Owned Demo deletion requires complete regression mapping');
    if (!names.has('root incremental typecheck'))
      checks.push({
        label: 'root incremental typecheck',
        cwd: '.',
        argv: [
          'npm',
          'run',
          'typecheck',
          '--',
          '--incremental',
          '--tsBuildInfoFile',
          '.tmp/root-typecheck.tsbuildinfo',
        ],
      });
  }
  if (fixtureEligible) {
    const node = checks.find((check) => check.label === 'node tests');
    if (!names.has('structure') || !consumers.every((file) => node?.argv.includes(file)))
      reasons.push('Reviewed Python fixture move requires structure and both mapped consumers');
  }
  const sorted = checks
    .map((check, index) => ({ check, index }))
    .sort(
      (a, b) =>
        (a.check.label.startsWith('syntax:') ? -1 : priority.get(a.check.label)) -
          (b.check.label.startsWith('syntax:') ? -1 : priority.get(b.check.label)) ||
        a.index - b.index,
    )
    .map((item) => item.check);
  return {
    review: reasons,
    checks: reasons.length ? [] : sorted,
    ...(cssEligible || reviewedDeletion ? { visualReviewRequired: true } : {}),
    ...(reviewedDeletion ? { templateBundleReviewRequired: true } : {}),
    ...(hostingEligible && reasons.length === 0 ? { hostingDeletionReviewed: true } : {}),
    ...(demoEligible && reasons.length === 0 ? { demoDeletionReviewed: true } : {}),
    ...(fixtureEligible && reasons.length === 0 ? { pythonFixtureMoveReviewed: true } : {}),
  };
}

/**
 * One manual run executes ONLY explicitly approved check categories from the
 * prepared exact-SHA plan; no "all" or implicit suite expansion option.
 * Standing owner consent does not remove the exact-SHA and scope requirements.
 */
const approvalLabels = new Map([
  ['format', 'changed-file format'],
  ['structure', 'structure'],
  ['boundaries', 'boundaries'],
  ['docs', 'docs'],
  ['markdown', 'changed markdown lint'],
  ['root-lint', 'root changed-file lint'],
  ['admin-lint', 'admin changed-file lint'],
  ['root-types', 'root incremental typecheck'],
  ['admin-types', 'admin incremental typecheck'],
  ['node', 'node tests'],
  ['ui', 'ui tests'],
]);

export function selectApprovedVerification(
  checks,
  scope,
  {
    visualReviewRequired = false,
    templateBundleReviewRequired = false,
    hostingDeletionReviewed = false,
    demoDeletionReviewed = false,
    pythonFixtureMoveReviewed = false,
  } = {},
) {
  if (
    !Array.isArray(checks) ||
    typeof scope !== 'string' ||
    !/^[a-z-]+(?:,[a-z-]+)*$/.test(scope) ||
    scope.length > 160
  )
    throw new Error('Invalid explicit QA scope');
  const ids = scope.split(',');
  if (pythonFixtureMoveReviewed && !['structure', 'syntax', 'node'].every((id) => ids.includes(id)))
    throw new Error('Reviewed Python fixture move requires structure, syntax and node QA');
  if (
    demoDeletionReviewed &&
    !['format', 'structure', 'boundaries', 'root-types', 'admin-types', 'node', 'ui'].every((id) =>
      ids.includes(id),
    )
  )
    throw new Error('Reviewed Demo deletion requires complete mapped QA');
  if (
    hostingDeletionReviewed &&
    !['format', 'admin-types', 'node', 'ui'].every((id) => ids.includes(id))
  )
    throw new Error('Reviewed Hosting deletion requires format, admin-types, node and ui QA');
  if (
    templateBundleReviewRequired &&
    !['admin-types', 'node', 'ui'].every((id) => ids.includes(id))
  )
    throw new Error('Reviewed stylesheet deletion requires admin-types, node and ui QA');
  if (
    visualReviewRequired &&
    !templateBundleReviewRequired &&
    !['format', 'admin-types', 'ui'].every((id) => ids.includes(id))
  )
    throw new Error('Reviewed CSS requires format, admin-types and ui QA');
  if (
    new Set(ids).size !== ids.length ||
    ids.some((id) => id !== 'syntax' && !approvalLabels.has(id))
  )
    throw new Error('Duplicate or unknown approved QA scope');
  const matched = new Map(ids.map((id) => [id, 0]));
  const selected = checks.filter((check) => {
    const id = check.label.startsWith('syntax: ')
      ? 'syntax'
      : [...approvalLabels].find(([, label]) => label === check.label)?.[0];
    if (!id || !matched.has(id)) return false;
    matched.set(id, matched.get(id) + 1);
    return true;
  });
  if (selected.length === 0 || [...matched.values()].some((count) => count === 0))
    throw new Error('Approved QA scope is absent from this exact-source plan');
  return selected;
}

/** Explicit fast-flow file scope: narrow mapped tests, never invent a command. */
export function focusApprovedTests(checks, files, changed, prepared = {}) {
  if (
    !Array.isArray(files) ||
    !files.length ||
    new Set(files).size !== files.length ||
    files.some(
      (file) =>
        typeof file !== 'string' ||
        !/^(?:tests\/quality\/[A-Za-z0-9_.-]+\.test\.mjs|apps\/admin\/tests\/[A-Za-z0-9_.-]+\.test\.tsx?)$/.test(
          file,
        ),
    )
  )
    throw new Error('Invalid focused QA file list');
  if (
    prepared.visualReviewRequired ||
    prepared.templateBundleReviewRequired ||
    prepared.hostingDeletionReviewed ||
    prepared.demoDeletionReviewed
  )
    throw new Error('Reviewed foundation changes require the complete mapped test scope');

  const matched = new Set();
  const deferred = [];
  const selected = checks.map((check) => {
    const node = check.label === 'node tests';
    const ui = check.label === 'ui tests';
    if (!node && !ui) return check;
    const offset = node ? 2 : 4;
    const prefix = ui ? 'apps/admin/' : '';
    const candidates = check.argv.slice(offset).map((file) => prefix + file);
    const chosen = candidates.filter((file) => files.includes(file));
    if (!chosen.length) throw new Error('Selected test category has no focused files');
    if (changed.some((file) => candidates.includes(file) && !chosen.includes(file)))
      throw new Error('Focused QA cannot omit a changed test file');
    for (const file of chosen) matched.add(file);
    deferred.push(...candidates.filter((file) => !matched.has(file)));
    return {
      ...check,
      argv: [...check.argv.slice(0, offset), ...chosen.map((file) => file.slice(prefix.length))],
    };
  });
  if (matched.size !== files.length) throw new Error('Focused QA file is not in the mapped scope');
  return { checks: selected, selectedFiles: [...matched], deferredFiles: deferred };
}

/** A terminal PASS is meaningful only for the same clean checkout throughout QA. */
export function isExactCleanCheckout(head, status, expectedSha) {
  return (
    /^[0-9a-f]{40}$/.test(expectedSha ?? '') &&
    head?.status === 0 &&
    typeof head.stdout === 'string' &&
    head.stdout.trim() === expectedSha &&
    status?.status === 0 &&
    typeof status.stdout === 'string' &&
    status.stdout.trim() === ''
  );
}

/**
 * Keep every approved test file in order. A8 measured memory pressure requires
 * bounded Node batches as well as the existing UI batches. No retries,
 * concurrent batches, omitted files or successful partial receipts.
 */
export function runScopedCheck(check, execute) {
  const ui = check.label === 'ui tests';
  const node = check.label === 'node tests';
  if (!ui && !node) return execute(check);
  const offset = ui ? 4 : 2;
  const groupSize = ui ? 5 : 3;
  const prefix = ui ? 'npm run test:ui --' : 'node --test';
  const expectedCwd = ui ? 'apps/admin' : '.';
  const pattern = ui
    ? /^tests\/[A-Za-z0-9_./-]+\.test\.tsx?$/
    : /^tests\/quality\/[A-Za-z0-9_.-]+\.test\.mjs$/;
  const files = check.argv.slice(offset);
  if (
    check.cwd !== expectedCwd ||
    check.argv.slice(0, offset).join(' ') !== prefix ||
    files.length === 0 ||
    new Set(files).size !== files.length ||
    files.some((file) => !pattern.test(file))
  )
    throw new Error('Invalid approved ' + (ui ? 'UI' : 'Node') + ' file list');
  const batches = [];
  let failed = null;
  let elapsedMs = 0;
  for (let i = 0; i < files.length; i += groupSize) {
    const group = files.slice(i, i + groupSize);
    if (failed) {
      batches.push({ files: group, status: 'SKIPPED', reason: 'earlier-batch-failed' });
      continue;
    }
    const outcome = execute({ ...check, argv: [...check.argv.slice(0, offset), ...group] });
    elapsedMs += outcome.elapsedMs ?? 0;
    const ok = outcome.ok === true && outcome.code === 0;
    batches.push({
      files: group,
      status: ok ? 'PASS' : 'FAIL',
      code: outcome.code ?? null,
      elapsedMs: outcome.elapsedMs ?? null,
    });
    if (!ok) failed = outcome;
  }
  return {
    ok: failed === null,
    code: failed ? (failed.code ?? null) : 0,
    elapsedMs,
    batches,
    ...(failed ? { error: failed.error ?? (ui ? 'UI batch failed' : 'Node batch failed') } : {}),
  };
}

export function runChangedVerification(checks, execute) {
  const results = [];
  const failedChecks = [];
  // Even in a separately approved run, collect all inexpensive diagnostics.
  // If they fail, do not spend minutes on Node/UI regression.
  const expensive = new Set([
    'root incremental typecheck',
    'admin incremental typecheck',
    'node tests',
    'ui tests',
  ]);
  for (const check of checks) {
    if (failedChecks.length && expensive.has(check.label)) {
      results.push({ label: check.label, status: 'SKIPPED', reason: 'earlier-check-failed' });
      continue;
    }
    const outcome = execute(check);
    const status = outcome?.ok === true ? 'PASS' : 'FAIL';
    results.push({
      label: check.label,
      status,
      code: outcome?.code ?? null,
      elapsedMs: outcome?.elapsedMs ?? null,
      ...(outcome?.batches ? { batches: outcome.batches } : {}),
      ...(status === 'FAIL' ? { error: outcome?.error ?? 'Check failed' } : {}),
    });
    if (status === 'FAIL') failedChecks.push(check.label);
  }
  return failedChecks.length
    ? { status: 'FAIL', failedAt: failedChecks[0], failedChecks, checks: results }
    : { status: 'PASS', checks: results };
}

/**
 * Keep the failing Vitest assertion and test name visible even when jsdom
 * appends a large DOM dump after the reporter summary.
 */
export function compactCheckFailure(stdout, stderr, failure) {
  const ansi = new RegExp(String.fromCharCode(27) + '\\[[0-9;]*m', 'g');
  const clean = (value) => String(value ?? '').replace(ansi, '');
  const all = [clean(stdout), clean(stderr), clean(failure)].filter(Boolean).join('\n');
  const lines = all
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const failedTests = lines.filter((line) => /^[×✗✖]\s/.test(line));
  const names = lines.filter((line) => /^(?:FAIL\b|❯\s)/.test(line));
  const locations = lines.filter((line) =>
    /(?:\.(?:mjs|js|ts|tsx)$|^\d+:\d+\s+error\b|\berror\s{2,})/.test(line),
  );
  const causes = lines.filter((line) =>
    /^(?:[A-Za-z]*Error:|[→➜]\s|Expected:|Received:|Timed out\b|Test timed out\b)/.test(line),
  );
  const summary = lines.filter((line) =>
    /^(?:Test Files\b|Tests\b|AssertionError\b|TestingLibraryElementError\b|Error:)/.test(line),
  );
  const selected = [
    ...new Set([
      ...failedTests.slice(0, 24),
      ...causes.slice(0, 8),
      ...names.slice(0, 10),
      ...locations.slice(0, 6),
      ...summary.slice(-8),
    ]),
  ].join('\n');
  return (selected || all.slice(-1800)).slice(0, 1800);
}
