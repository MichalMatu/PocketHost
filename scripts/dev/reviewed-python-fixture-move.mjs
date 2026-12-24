// Exact PH-03 fixture-only relocation. This never approves a different deletion.
export const fixtureOld = 'tests/quality/python-project-runtime-fixture.mjs';
export const fixtureNew = 'scripts/quality/python-project-runtime-fixture.mjs';
export const consumers = [
  'tests/quality/python-project-runtime-data.test.mjs',
  'tests/quality/python-project-runtime.test.mjs',
];
const pinnedBase = 'ac1db83edd2e5923b12c9f712166fb84f1390a73';
const oldImport = "'./python-project-runtime-fixture.mjs'";
const newImport = "'../../scripts/quality/python-project-runtime-fixture.mjs'";
const pathNeedle = 'python-project-runtime-fixture.mjs';

export function verifyPythonFixtureMove(base, head, git) {
  if (base !== pinnedBase || !/^[0-9a-f]{40}$/.test(head ?? '')) return false;
  const read = (args) => {
    const r = git(args);
    return r?.status === 0 && !r.error && typeof r.stdout === 'string' ? r.stdout : null;
  };
  const entry = (rev, file) => {
    const value = read(['ls-tree', rev, '--', file]);
    if (value === '') return '';
    const match = /^100644 blob ([0-9a-f]{40})\t([^\n]+)\n$/.exec(value ?? '');
    return match && match[2] === file ? match[1] : null;
  };
  const original = entry(base, fixtureOld);
  if (!original || entry(head, fixtureOld) !== '' || entry(base, fixtureNew) !== '') return false;
  if (entry(head, fixtureNew) !== original) return false;
  for (const file of consumers) {
    if (!entry(base, file) || !entry(head, file)) return false;
    const before = read(['show', base + ':' + file]);
    const after = read(['show', head + ':' + file]);
    if (before === null || before.split(oldImport).length !== 2) return false;
    if (after !== before.replace(oldImport, newImport)) return false;
  }
  for (const rev of [base, head]) {
    const output = read([
      'grep',
      '-l',
      '-F',
      pathNeedle,
      rev,
      '--',
      'app',
      'apps',
      'src',
      'tests',
      'scripts',
    ]);
    if (output === null) return false;
    const seen = output
      .trim()
      .split('\n')
      .map((line) => line.slice(rev.length + 1));
    const allowed = [fixtureOld, fixtureNew, ...consumers];
    if (rev === head)
      allowed.push(
        'scripts/dev/reviewed-python-fixture-move.mjs',
        'tests/quality/reviewed-python-fixture-move.test.mjs',
      );
    if (
      !consumers.every((file) => seen.includes(file)) ||
      !seen.every((file) => allowed.includes(file))
    )
      return false;
  }
  return true;
}
