#!/usr/bin/env node
/**
 * One-shot Samsung Local Agent gate. Reuses the existing changed-checks
 * dependency graph. PLAN ONLY unless an independent, owner-approved exact-SHA
 * --execute invocation is provided. Never called by FAST FLOW deployment.
 * NEVER installs packages, deploys, restarts processes, or changes services.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  prepareChangedVerification,
  runChangedVerification,
  runScopedCheck,
  selectApprovedVerification,
  focusApprovedTests,
  compactCheckFailure,
  isExactCleanCheckout,
} from './verify-changed-policy.mjs';
import { verifyPythonFixtureMove } from './reviewed-python-fixture-move.mjs';
import { resolveTermuxCheckCommand } from './termux-check-command.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const baseFlag = argv.filter((x) => x.startsWith('--base='));
const executeFlags = argv.filter((x) => x === '--execute');
const approvalFlags = argv.filter((x) => x.startsWith('--approved-head='));
const scopeFlags = argv.filter((x) => x.startsWith('--approved-checks='));
const execute = executeFlags.length === 1;
const approvedHead = approvalFlags[0]?.slice('--approved-head='.length);
const approvedScope = scopeFlags[0]?.slice('--approved-checks='.length);
const fileFlags = argv.filter((x) => x.startsWith('--approved-test-files='));
const approvedFiles = fileFlags[0]?.slice('--approved-test-files='.length).split(',');
const planOnly = !execute;
const adminLint = argv.includes('--admin-lint');
const cssFlags = argv.filter((x) => x === '--reviewed-index-css');
const reviewedCss = cssFlags.length === 1;
const templateFlags = argv.filter((x) => x === '--reviewed-unused-app-css-deletion');
const reviewedTemplateDeletion = templateFlags.length === 1;
const transitionFlags = argv.filter((x) => x === '--reviewed-unused-transition-deletion');
const reviewedTransitionDeletion = transitionFlags.length === 1;
const hostingFlags = argv.filter((x) => x === '--reviewed-retired-hosting-deletion');
const reviewedHostingDeletion = hostingFlags.length === 1;
const demoFlags = argv.filter((x) => x === '--reviewed-owned-demo-deletion');
const reviewedDemoDeletion = demoFlags.length === 1;
const pythonFixtureFlags = argv.filter((x) => x === '--reviewed-python-fixture-move');
const reviewedPythonFixtureMove = pythonFixtureFlags.length === 1;
const timeoutFlag = argv.filter((x) => x.startsWith('--timeout-ms='));
const allowed = argv.every(
  (x) =>
    x.startsWith('--base=') ||
    x.startsWith('--timeout-ms=') ||
    x === '--plan' ||
    x === '--admin-lint' ||
    x === '--reviewed-index-css' ||
    x === '--reviewed-unused-app-css-deletion' ||
    x === '--reviewed-unused-transition-deletion' ||
    x === '--reviewed-retired-hosting-deletion' ||
    x === '--reviewed-owned-demo-deletion' ||
    x === '--reviewed-python-fixture-move' ||
    x === '--execute' ||
    x.startsWith('--approved-head=') ||
    x.startsWith('--approved-checks=') ||
    x.startsWith('--approved-test-files='),
);
const base = baseFlag[0]?.slice('--base='.length);
const timeoutMs = timeoutFlag.length
  ? Number(timeoutFlag[0].slice('--timeout-ms='.length))
  : 180000;
const reviewFlags = [
  cssFlags,
  templateFlags,
  transitionFlags,
  hostingFlags,
  demoFlags,
  pythonFixtureFlags,
];
const optionsValid =
  allowed &&
  baseFlag.length === 1 &&
  /^[0-9a-f]{7,40}$/.test(base ?? '') &&
  executeFlags.length <= 1 &&
  approvalFlags.length <= 1 &&
  scopeFlags.length <= 1 &&
  fileFlags.length <= 1 &&
  (fileFlags.length === 0 || execute) &&
  cssFlags.length <= 1 &&
  templateFlags.length <= 1 &&
  transitionFlags.length <= 1 &&
  hostingFlags.length <= 1 &&
  demoFlags.length <= 1 &&
  reviewFlags.flat().length <= 1 &&
  (execute
    ? approvalFlags.length === 1 &&
      /^[0-9a-f]{40}$/.test(approvedHead ?? '') &&
      scopeFlags.length === 1 &&
      typeof approvedScope === 'string' &&
      approvedScope.length > 0
    : approvalFlags.length === 0 && scopeFlags.length === 0) &&
  !(execute && argv.includes('--plan')) &&
  timeoutFlag.length <= 1 &&
  Number.isSafeInteger(timeoutMs) &&
  timeoutMs >= 30000 &&
  timeoutMs <= 300000;

function command(file, args, cwd, timeout = timeoutMs) {
  return spawnSync(file, args, {
    cwd,
    encoding: 'utf8',
    timeout,
    maxBuffer: 2 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function emit(report, code) {
  const receipt = { kind: 'PocketHostVerifyChanged', ...report };
  if (!planOnly && process.platform === 'android') {
    const dir = path.join(root, '.tmp');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'verify-changed-last.json'), JSON.stringify(receipt) + '\n', {
      mode: 0o600,
    });
  }
  console.log(JSON.stringify(receipt));
  process.exitCode = code;
}

function tail(output) {
  // Compact terminal evidence; never print full command output.
  const ansi = new RegExp(String.fromCharCode(27) + '\\[[0-9;]*m', 'g');
  return String(output ?? '')
    .replace(ansi, '')
    .slice(-1800);
}

if (!optionsValid) {
  emit(
    {
      status: 'INVALID_ARGUMENTS',
      reason:
        'Plan only by default. Execution requires separate consent: --base=<sha> --execute --approved-head=<40-hex-sha> --approved-checks=<exact-check-ids>',
    },
    2,
  );
} else if (!planOnly && process.platform !== 'android') {
  emit(
    {
      status: 'HOLD',
      reason:
        'Manual testing is allowed only on Samsung Termux through Local Agent with standing scoped owner consent.',
    },
    2,
  );
} else {
  try {
    const started = Date.now();
    const planningStarted = performance.now();
    const preview = command(
      process.execPath,
      ['scripts/dev/changed-checks.mjs', '--base=' + base, ...(adminLint ? ['--admin-lint'] : [])],
      root,
      60000,
    );
    if (preview.error || preview.status !== 0) {
      throw new Error(
        'Changed-source planning failed: ' +
          tail(preview.stderr || preview.error?.message || preview.stdout),
      );
    }
    const planningMs = Math.round(performance.now() - planningStarted);
    const plan = JSON.parse(preview.stdout);
    if (!/^[0-9a-f]{40}$/.test(plan.head ?? '')) throw new Error('Invalid planned HEAD');
    if (plan.uxLock?.status !== 'PASS' || plan.uxLock.target !== plan.head)
      throw new Error('Missing exact UX-LOCK planning evidence');
    if (execute && plan.head !== approvedHead)
      throw new Error('Test approval is pinned to another source SHA; no tests executed');
    const prepared = prepareChangedVerification(plan, {
      reviewedCss,
      reviewedTemplateDeletion,
      reviewedTransitionDeletion,
      reviewedHostingDeletion,
      reviewedDemoDeletion,
      reviewedPythonFixtureMove,
      pythonFixtureMoveVerified:
        reviewedPythonFixtureMove &&
        verifyPythonFixtureMove(plan.base, plan.head, (args) => command('git', args, root, 10000)),
    });
    const categoryChecks =
      execute && prepared.review.length === 0
        ? selectApprovedVerification(prepared.checks, approvedScope, prepared)
        : prepared.checks;
    const focused =
      execute && approvedFiles && prepared.review.length === 0
        ? focusApprovedTests(categoryChecks, approvedFiles, plan.changed, prepared)
        : null;
    const selectedChecks = focused?.checks ?? categoryChecks;
    const common = {
      base,
      head: plan.head,
      uxLock: plan.uxLock,
      planning: { ...plan.planning, totalMs: planningMs },
      changed: plan.changed,
      review: prepared.review,
      ...(prepared.visualReviewRequired ? { visualAcceptance: 'PENDING_BEFORE_AFTER' } : {}),
      ...(prepared.templateBundleReviewRequired
        ? { bundleAcceptance: 'PENDING_BEFORE_AFTER' }
        : {}),
      ...(prepared.hostingDeletionReviewed ? { hostingDeletionReviewed: true } : {}),
      ...(prepared.demoDeletionReviewed ? { demoDeletionReviewed: true } : {}),
      ...(prepared.pythonFixtureMoveReviewed ? { pythonFixtureMoveReviewed: true } : {}),
      plannedChecks: selectedChecks.map((x) => x.label),
      ...(execute ? { approvedChecks: approvedScope } : {}),
      ...(focused
        ? {
            testScope: 'focused',
            selectedTestFiles: focused.selectedFiles,
            deferredMappedTestFiles: focused.deferredFiles,
          }
        : {}),
      adminLint: adminLint ? 'opt-in' : 'deferred',
    };
    if (prepared.review.length) {
      emit(
        {
          ...common,
          status: 'MANUAL_REVIEW',
          reason: 'Unmapped or high-risk changes require explicit review; no checks executed.',
          durationMs: Date.now() - started,
        },
        planOnly ? 0 : 2,
      );
    } else if (planOnly) {
      emit(
        {
          ...common,
          status: plan.changed.length ? 'PLAN' : 'NO_CHANGES',
          durationMs: Date.now() - started,
        },
        0,
      );
    } else if (plan.changed.length === 0) {
      emit({ ...common, status: 'NO_CHANGES', checks: [], durationMs: Date.now() - started }, 0);
    } else {
      const before = command('git', ['rev-parse', 'HEAD'], root, 10000);
      const clean = command('git', ['status', '--porcelain'], root, 10000);
      if (!isExactCleanCheckout(before, clean, plan.head)) {
        throw new Error('Checkout changed after the plan; verification refused');
      }
      const result = runChangedVerification(selectedChecks, (check) =>
        runScopedCheck(check, (batch) => {
          const began = Date.now();
          const resolved = resolveTermuxCheckCommand(batch, root, process.execPath);
          const output = command(resolved.file, resolved.args, path.join(root, batch.cwd));
          const ok = !output.error && output.status === 0;
          return {
            ok,
            code: output.status,
            elapsedMs: Date.now() - began,
            ...(ok
              ? {}
              : {
                  error: compactCheckFailure(
                    output.stdout,
                    output.stderr,
                    output.error?.message || 'Command failed',
                  ),
                }),
          };
        }),
      );
      // A formatter or test could have modified tracked code mid-run. Do not
      // certify the planned SHA without a second independent Git readback.
      const after = command('git', ['rev-parse', 'HEAD'], root, 10000);
      const finalClean = command('git', ['status', '--porcelain'], root, 10000);
      if (!isExactCleanCheckout(after, finalClean, plan.head)) {
        emit(
          {
            ...common,
            status: 'HOLD',
            reason: 'Checkout changed during QA; exact-source verification is invalid.',
            checks: result.checks,
            durationMs: Date.now() - started,
          },
          2,
        );
      } else {
        emit(
          { ...common, ...result, durationMs: Date.now() - started },
          result.status === 'PASS' ? 0 : 1,
        );
      }
    }
  } catch (error) {
    emit({ status: 'HOLD', base, reason: String(error?.message ?? error).slice(0, 2200) }, 2);
  }
}
