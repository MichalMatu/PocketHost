import assert from 'node:assert/strict';
import test from 'node:test';
import {
  consumers,
  fixtureNew,
  fixtureOld,
  verifyPythonFixtureMove,
} from '../../scripts/dev/reviewed-python-fixture-move.mjs';
import {
  prepareChangedVerification,
  selectApprovedVerification,
} from '../../scripts/dev/verify-changed-policy.mjs';

const base = 'ac1db83edd2e5923b12c9f712166fb84f1390a73';
const head = 'f'.repeat(40);
const original = 'a'.repeat(40);
const oldLine = "import { fixture } from './python-project-runtime-fixture.mjs';\n";
const newLine =
  "import { fixture } from '../../scripts/quality/python-project-runtime-fixture.mjs';\n";

function gitFixture({
  changedBlob,
  retained,
  symlink,
  extraUser,
  changedConsumer,
  failedRead,
} = {}) {
  const ok = (stdout) => ({ status: 0, stdout });
  return ([arg, a, b, d, rev]) => {
    if (arg === 'ls-tree') {
      const file = d;
      if ((file === fixtureOld && a === head && !retained) || (file === fixtureNew && a === base))
        return ok('');
      const blob = changedBlob && file === fixtureNew ? 'b'.repeat(40) : original;
      const mode = symlink && file === fixtureNew ? '120000' : '100644';
      return ok(mode + ' blob ' + blob + '\t' + file + '\n');
    }
    if (arg === 'show') {
      if (failedRead) return { status: 128, stdout: '' };
      if (a.startsWith(base)) return ok(oldLine);
      return ok(newLine + (changedConsumer ? '// other change\n' : ''));
    }
    if (arg === 'grep') {
      return ok(
        [...consumers, ...(extraUser ? ['src/extra.ts'] : [])]
          .map((file) => rev + ':' + file)
          .join('\n') + '\n',
      );
    }
    return { status: 128, stdout: '' };
  };
}

test('fixture review proves one byte-identical move and only the two import changes', () => {
  assert.equal(verifyPythonFixtureMove(base, head, gitFixture()), true);
  assert.equal(verifyPythonFixtureMove(head, base, gitFixture()), false);
  for (const change of [
    'changedBlob',
    'retained',
    'symlink',
    'extraUser',
    'changedConsumer',
    'failedRead',
  ])
    assert.equal(
      verifyPythonFixtureMove(base, head, gitFixture({ [change]: true })),
      false,
      change,
    );
});

test('fixture review does not release other deletion holds and keeps required QA', () => {
  const plan = {
    base,
    head,
    changed: [fixtureOld, fixtureNew, ...consumers],
    deletedPaths: [fixtureOld],
    review: ['Deletion needs explicit impact review: ' + fixtureOld],
    commands: [
      { label: 'structure', cwd: '.', argv: ['node', 'scripts/quality/check-structure.mjs'] },
      { label: 'node tests', cwd: '.', argv: ['node', '--test', ...consumers] },
    ],
  };
  const consent = { reviewedPythonFixtureMove: true, pythonFixtureMoveVerified: true };
  const accepted = prepareChangedVerification(plan, consent);
  assert.equal(accepted.pythonFixtureMoveReviewed, true);
  assert.throws(() => selectApprovedVerification(accepted.checks, 'syntax,node', accepted));
  assert.equal(
    selectApprovedVerification(accepted.checks, 'structure,syntax,node', accepted).length,
    5,
  );
  for (const candidate of [
    { ...plan, deletedPaths: [fixtureOld, 'scripts/other.mjs'] },
    { ...plan, changed: [fixtureOld, 'scripts/other.mjs', ...consumers] },
    { ...plan, review: [...plan.review, 'Unrelated review'] },
    { ...plan, commands: plan.commands.slice(0, 1) },
  ])
    assert.equal(prepareChangedVerification(candidate, consent).checks.length, 0);
  assert.equal(prepareChangedVerification(plan).checks.length, 0);
});
