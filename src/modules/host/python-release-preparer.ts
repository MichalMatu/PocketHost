import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { PythonRuntimeSelection } from '../../shared/python-runtime-selection.ts';
import { absent, checkedDirectory } from './node-runit-storage.ts';
import { runPythonForeground } from './python-foreground.ts';
import {
  assertReviewedPythonRequirements,
  PYTHON_WHEEL_INDEX,
} from './python-requirements-policy.ts';
import type { PythonLaunchPlan } from './python-launch-plan.ts';

const PREFIX = '/data/data/com.termux/files/usr';
const GUEST_SOURCE = '/mnt/pockethost-app';
const GUEST_VENV = '/mnt/pockethost-venv';

type Execute = typeof runPythonForeground;

function privateDirectory(folder: string): void {
  checkedDirectory(folder);
  if ((lstatSync(folder).mode & 0o077) !== 0 || /[:\r\n\0]/.test(folder))
    throw new Error('Expected private release directory');
}

function regularFile(filename: string): Buffer {
  const stat = lstatSync(filename);
  if (
    !stat.isFile() ||
    stat.isSymbolicLink() ||
    stat.uid !== process.getuid?.() ||
    realpathSync(filename) !== filename ||
    stat.size > 1024 * 1024
  )
    throw new Error('Expected owned regular requirements file');
  return readFileSync(filename);
}

/**
 * Prepare only a new, independently attested inactive release.
 * This does not install host/guest OS packages, build a frontend or activate a service.
 */
export async function preparePythonReleaseVenv(
  spec: {
    releaseRoot: string;
    runtime: PythonRuntimeSelection;
    container: string;
    verifyCandidate: () => void;
  },
  execute: Execute = runPythonForeground,
): Promise<{ requirementsSha256: string | null; profile: 'debian12-arm64' }> {
  if (spec.runtime.profile !== 'debian12-arm64' || !/^[a-z][a-z0-9-]{0,62}$/.test(spec.container))
    throw new Error('Debian release preparation requires a qualified guest profile');
  const root = spec.releaseRoot;
  const source = path.join(root, 'source');
  const venv = path.join(root, 'venv');
  const marker = path.join(root, '.python-prepare-session.jsonl');
  const receipt = path.join(root, '.python-venv-prepared.json');
  spec.verifyCandidate();
  privateDirectory(root);
  checkedDirectory(source);
  if (!absent(venv) || !absent(marker) || !absent(receipt))
    throw new Error('Existing Python preparation must be reconciled before retry');

  const requirements = spec.runtime.source.requirementsFile;
  const hashRequirements = (): string | null => {
    if (requirements === null) return null;
    if (
      !requirements.endsWith('.txt') ||
      requirements.split('/').some((part) => !part || part === '.' || part === '..') ||
      /[\\\r\n\0]/.test(requirements)
    )
      throw new Error('Invalid reviewed requirements path');
    const bytes = regularFile(path.join(source, requirements));
    assertReviewedPythonRequirements(bytes);
    return createHash('sha256').update(bytes).digest('hex');
  };
  const requirementsSha256 = hashRequirements();
  mkdirSync(venv, { mode: 0o700 });
  const run = async (command: string[]): Promise<void> => {
    spec.verifyCandidate();
    privateDirectory(venv);
    const plan: PythonLaunchPlan = {
      executable: PREFIX + '/bin/proot-distro',
      args: [
        'login',
        '--isolated',
        '--bind',
        source + ':' + GUEST_SOURCE,
        '--bind',
        venv + ':' + GUEST_VENV,
        '--work-dir',
        GUEST_SOURCE,
        spec.container,
        '--',
        ...command,
      ],
      cwd: source,
      environment: {
        PATH: PREFIX + '/bin',
        HOME: root,
        PREFIX,
        TMPDIR: PREFIX + '/tmp',
        LD_LIBRARY_PATH: PREFIX + '/lib',
      },
    };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 300000);
    let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        execute(plan, marker, controller.signal),
        new Promise<never>((_, reject) => {
          deadline = setTimeout(
            () => reject(new Error('Python preparation termination unverified')),
            315000,
          );
        }),
      ]);
      if (controller.signal.aborted || result.code !== 0 || !absent(marker))
        throw new Error('Python preparation failed or remains unverified');
    } finally {
      clearTimeout(timeout);
      clearTimeout(deadline);
    }
  };

  await run(['/usr/bin/python3', '-m', 'venv', '--copies', GUEST_VENV]);
  const python = GUEST_VENV + '/bin/python';
  if (requirements !== null) {
    if (hashRequirements() !== requirementsSha256)
      throw new Error('Reviewed requirements changed before installation');
    await run([
      python,
      '-m',
      'pip',
      '--isolated',
      '--disable-pip-version-check',
      '--no-input',
      'install',
      '--only-binary=:all:',
      '--index-url',
      PYTHON_WHEEL_INDEX,
      '--no-cache-dir',
      '-r',
      GUEST_SOURCE + '/' + requirements,
    ]);
  }
  await run([python, '-m', 'pip', '--isolated', 'check']);
  spec.verifyCandidate();
  if (hashRequirements() !== requirementsSha256)
    throw new Error('Reviewed requirements changed during preparation');
  privateDirectory(venv);
  const interpreter = lstatSync(path.join(venv, 'bin/python'));
  if (!interpreter.isFile() || (interpreter.mode & 0o111) === 0)
    throw new Error('Prepared release interpreter unavailable');
  const proof = { requirementsSha256, profile: 'debian12-arm64' as const };
  writeFileSync(receipt, JSON.stringify(proof) + '\n', { flag: 'wx', mode: 0o600 });
  return proof;
}
