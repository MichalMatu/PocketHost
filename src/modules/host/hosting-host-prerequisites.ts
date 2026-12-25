import { executeFixed, type Exec } from './termux-admin.ts';
import { readInstalledTermuxPackageEvidence } from './termux-package-catalog.ts';

/** Explicit admission for host preparation, not proof of guest readiness.
 * .104 was qualified previously; .105, proot-distro 5.12.0 and libtalloc 2.6.0 are the reviewed 25 Dec fresh-install solver candidates.
 * A new candidate must pass the same guest/runtime checks before activation. */
export const PYTHON_HOST_PACKAGES = {
  proot: ['5.1.107.104', '5.1.107.105'],
  'proot-distro': ['5.11.0', '5.12.0'],
  'libandroid-shmem': ['0.7'],
  libtalloc: ['2.5.0', '2.6.0'],
} as const;

const BASE = ['git', 'curl', 'python', 'python-pip', 'termux-services'] as const;
const APT = '/data/data/com.termux/files/usr/bin/apt-get';
const LIMIT = 64000;

// Standard shipped tools; installation is distinct from enabling their services.
// Keep this runtime contract shared by fresh bootstrap and explicit Packages repair.
export const STANDARD_HOST_TOOLS = [
  { package: 'ttyd', binary: 'ttyd', argv: ['--version'] },
  { package: 'restic', binary: 'restic', argv: ['version'] },
  { package: 'openssh', binary: 'ssh', argv: ['-V'] },
  { package: 'cloudflared', binary: 'cloudflared', argv: ['--version'] },
  { package: 'mosquitto', binary: 'mosquitto', argv: ['-h'] },
] as const;

/** Read-only: package presence, clean dpkg state and real executable startup.
 * No daemon start, user configuration, package mutation or implicit publication.
 */
export async function verifyStandardHostTools(run: Exec = executeFixed): Promise<void> {
  const evidence = await readInstalledTermuxPackageEvidence(run);
  if (evidence.state !== 'available') throw new Error('Standard package inventory unavailable');
  const installed = new Set(evidence.packages.map(({ name }) => name));
  const missing = STANDARD_HOST_TOOLS.filter(({ package: name }) => !installed.has(name));
  if (missing.length)
    throw new Error(
      'Missing standard packages: ' + missing.map(({ package: name }) => name).join(', '),
    );
  const options = {
    timeout: 15000,
    maxBuffer: LIMIT,
    outputLimit: LIMIT,
    env: { ...process.env, LC_ALL: 'C' },
  };
  const bin = '/data/data/com.termux/files/usr/bin/';
  const audit = await run(bin + 'dpkg', ['--audit'], options);
  if (audit.exit !== 0 || audit.output.trim())
    throw new Error('Package state requires reconciliation');
  const dependencies = await run(APT, ['-s', 'check'], options);
  if (dependencies.exit !== 0 || dependencies.output.length >= LIMIT)
    throw new Error('Package dependencies require reconciliation');
  for (const { binary, argv } of STANDARD_HOST_TOOLS) {
    try {
      const result = await run(bin + binary, [...argv], options);
      if (result.exit !== 0 || !result.output.trim() || result.output.length >= LIMIT)
        throw new Error('Unverified executable');
    } catch {
      throw new Error('Standard tool runtime failed: ' + binary);
    }
  }
}

type HostPackagePlan = {
  state:
    | 'unavailable'
    | 'base-incomplete'
    | 'version-conflict'
    | 'packages-present'
    | 'preview-ready'
    | 'review-required';
  missingBase: string[];
  missingPython: string[];
  versionConflicts: string[];
  selectedVersions: Record<string, string>;
  preview: string | null;
};

function selectedPlan(
  output: string,
  missing: Map<string, readonly string[]>,
): Map<string, string> | null {
  const lines = output.split(/\r?\n/);
  const summary = lines.filter((line) =>
    /^\d+ upgraded, \d+ newly installed, \d+ to remove\b/.test(line),
  );
  if (summary.length !== 1) return null;
  const counts = /^0 upgraded, (\d+) newly installed, 0 to remove(?:\s|$)/.exec(summary[0]!);
  if (!counts || Number(counts[1]) !== missing.size) return null;
  const observed = new Map<string, string>();
  const configured = new Map<string, string>();
  for (const line of lines) {
    if (/^(?:Remv|Purg)\s/.test(line) || /^[1-9]\d* not fully installed or removed/.test(line))
      return null;
    if (!/^(?:Inst|Conf)\s/.test(line)) continue;
    // A previous installed version in square brackets means an upgrade/downgrade.
    const match = /^(Inst|Conf) ([a-z0-9+.-]+) \(([^\s)]+)(?:\s|\))/.exec(line);
    if (!match || !missing.get(match[2]!)?.includes(match[3]!)) return null;
    const target = match[1] === 'Inst' ? observed : configured;
    if (target.has(match[2]!)) return null;
    target.set(match[2]!, match[3]!);
  }
  if (observed.size !== missing.size || configured.size !== missing.size) return null;
  for (const [name, version] of observed) if (configured.get(name) !== version) return null;
  return observed;
}

export type StandardHostPlan = {
  state: 'unavailable' | 'review-required' | 'packages-present' | 'preview-ready';
  missingStandard: string[];
  selectedVersions: Record<string, string>;
};

const standardOptions = {
  timeout: 45000,
  maxBuffer: LIMIT,
  outputLimit: LIMIT,
  env: { ...process.env, LC_ALL: 'C' },
};
const standardInstall = ['--no-upgrade', '--no-remove', '--no-install-recommends', 'install'];

// Use the same exact Inst/Conf validation as the Python planner, but admit the
// native solver's bounded new-only dependency closure instead of pinning today's catalog.
function standardClosure(
  output: string,
  installed: ReadonlySet<string>,
  required: readonly string[],
): Map<string, readonly string[]> | null {
  const versions = new Map<string, readonly string[]>();
  for (const line of output.split(/\r?\n/)) {
    if (!line.startsWith('Inst ')) continue;
    const match = /^Inst ([a-z0-9][a-z0-9+.-]{0,79}) \(([a-zA-Z0-9.+:~_-]{1,96})(?:\s|\))/.exec(
      line,
    );
    if (!match || installed.has(match[1]!) || versions.has(match[1]!)) return null;
    versions.set(match[1]!, [match[2]!]);
  }
  if (!versions.size || versions.size > 25 || required.some((name) => !versions.has(name)))
    return null;
  return selectedPlan(output, versions) ? versions : null;
}

/** One bounded read-only standard package plan, shared by install and Packages. */
export async function planStandardHostTools(run: Exec = executeFixed): Promise<StandardHostPlan> {
  const plan: StandardHostPlan = {
    state: 'unavailable',
    missingStandard: [],
    selectedVersions: {},
  };
  const evidence = await readInstalledTermuxPackageEvidence(run);
  if (evidence.state !== 'available') return plan;
  const installed = new Set(evidence.packages.map(({ name }) => name));
  plan.missingStandard = STANDARD_HOST_TOOLS.map(({ package: name }) => name).filter(
    (name) => !installed.has(name),
  );
  try {
    if (!plan.missingStandard.length) {
      await verifyStandardHostTools(run);
      return { ...plan, state: 'packages-present' };
    }
    const audit = await run(
      '/data/data/com.termux/files/usr/bin/dpkg',
      ['--audit'],
      standardOptions,
    );
    if (audit.exit !== 0 || audit.output.trim()) return { ...plan, state: 'review-required' };
    const dependencies = await run(APT, ['-s', 'check'], standardOptions);
    if (dependencies.exit !== 0 || dependencies.output.length >= LIMIT)
      return { ...plan, state: 'review-required' };
    const preview = await run(
      APT,
      ['-s', ...standardInstall, ...plan.missingStandard],
      standardOptions,
    );
    const closure =
      preview.exit === 0 && preview.output.length < LIMIT
        ? standardClosure(preview.output, installed, plan.missingStandard)
        : null;
    if (!closure) return { ...plan, state: 'review-required' };
    return {
      ...plan,
      state: 'preview-ready',
      selectedVersions: Object.fromEntries(
        [...closure].map(([name, versions]) => [name, versions[0]!]),
      ),
    };
  } catch {
    return { ...plan, state: 'review-required' };
  }
}

/** Install only the reviewed new packages; no service start or implicit upgrade.
 * Existing broken/partial package state needs review, not a blind retry.
 */
export async function prepareStandardHostTools(
  reviewed: Pick<StandardHostPlan, 'missingStandard' | 'selectedVersions'>,
  run: Exec = executeFixed,
): Promise<void> {
  const current = await planStandardHostTools(run);
  if (current.state === 'packages-present') return;
  if (current.state !== 'preview-ready') throw new Error('Standard package plan requires review');
  const same = (left: readonly string[], right: readonly string[]) =>
    left.length === right.length && left.every((name, i) => name === right[i]);
  if (
    !same(current.missingStandard, reviewed.missingStandard) ||
    !same(
      Object.keys(current.selectedVersions).sort(),
      Object.keys(reviewed.selectedVersions).sort(),
    ) ||
    Object.entries(current.selectedVersions).some(
      ([name, version]) => reviewed.selectedVersions[name] !== version,
    )
  )
    throw new Error('Reviewed standard package plan changed');
  const closure = new Map(
    Object.entries(current.selectedVersions).map(([name, version]) => [name, [version]]),
  );
  const args = [
    ...standardInstall,
    ...Object.entries(current.selectedVersions).map(([name, version]) => name + '=' + version),
  ];
  const simulation = await run(APT, ['-s', ...args], standardOptions);
  if (
    simulation.exit !== 0 ||
    simulation.output.length >= LIMIT ||
    !selectedPlan(simulation.output, closure)
  )
    throw new Error('Exact standard package plan changed');
  // Fetch before any dpkg mutation. Only a confirmed download-only 404 may
  // refresh signed indexes once, and only the identical reviewed plan may proceed.
  const download = async () => {
    const result = await run(APT, ['-y', '--download-only', ...args], {
      ...standardOptions,
      timeout: 600000,
    });
    if (result.exit !== 0) throw new Error('Standard package download unconfirmed');
  };
  try {
    await download();
  } catch (error) {
    const stderr =
      error && typeof error === 'object' && 'stderr' in error && typeof error.stderr === 'string'
        ? error.stderr
        : '';
    if (!/failed to fetch[^\n]*\b404\b/i.test(stderr))
      throw new Error('Standard package download failed; inspect package indexes', {
        cause: error,
      });
    const refreshed = await run(APT, ['-o', 'APT::Update::Error-Mode=any', 'update'], {
      ...standardOptions,
      timeout: 120000,
    });
    if (refreshed.exit !== 0) throw new Error('Signed package index refresh incomplete');
    const next = await planStandardHostTools(run);
    if (
      next.state !== 'preview-ready' ||
      !same(next.missingStandard, current.missingStandard) ||
      !same(
        Object.keys(next.selectedVersions).sort(),
        Object.keys(current.selectedVersions).sort(),
      ) ||
      Object.entries(current.selectedVersions).some(
        ([name, version]) => next.selectedVersions[name] !== version,
      )
    )
      throw new Error('Standard package plan changed after refresh; review again');
    await download();
  }
  const exact = await run(APT, ['-s', ...args], standardOptions);
  if (exact.exit !== 0 || exact.output.length >= LIMIT || !selectedPlan(exact.output, closure))
    throw new Error('Exact standard package plan changed before apply');
  const applied = await run(APT, ['-y', '--no-download', ...args], {
    ...standardOptions,
    timeout: 600000,
  });
  if (applied.exit !== 0) throw new Error('Standard package preparation requires reconciliation');
  const evidence = await readInstalledTermuxPackageEvidence(run);
  const versions = new Map(evidence.packages.map(({ name, version }) => [name, version]));
  if (
    evidence.state !== 'available' ||
    Object.entries(current.selectedVersions).some(
      ([name, version]) => versions.get(name) !== version,
    )
  )
    throw new Error('Standard package preparation not confirmed');
  await verifyStandardHostTools(run);
}

/** One read-only plan for installer and existing-install repair. Reuse dpkg
 * evidence and the native APT solver; never refresh indexes, install packages,
 * switch access modes or infer guest readiness from this result.
 * Apply must revalidate this plan using its exact selected versions. */
export async function planHostingHostPackages(run: Exec = executeFixed): Promise<HostPackagePlan> {
  const unavailable: HostPackagePlan = {
    state: 'unavailable',
    missingBase: [],
    missingPython: [],
    versionConflicts: [],
    selectedVersions: {},
    preview: null,
  };
  const evidence = await readInstalledTermuxPackageEvidence(run);
  if (evidence.state !== 'available') return unavailable;
  const installed = new Map(evidence.packages.map((pkg) => [pkg.name, pkg.version]));
  const missingBase: string[] = BASE.filter((name) => !installed.has(name));
  if (!installed.has('nodejs') && !installed.has('nodejs-lts')) missingBase.push('nodejs');
  const required: Array<[string, readonly string[]]> = Object.entries(PYTHON_HOST_PACKAGES);
  const missing = new Map(required.filter(([name]) => !installed.has(name)));
  const versionConflicts = required
    .filter(([name, versions]) => installed.has(name) && !versions.includes(installed.get(name)!))
    .map(([name]) => name);
  const present = Object.fromEntries(
    required
      .filter(([name, versions]) => versions.includes(installed.get(name) ?? ''))
      .map(([name]) => [name, installed.get(name)!]),
  );
  const plan: HostPackagePlan = {
    ...unavailable,
    missingBase,
    missingPython: [...missing.keys()],
    versionConflicts,
    selectedVersions: present,
  };
  if (missingBase.length) return { ...plan, state: 'base-incomplete' };
  if (versionConflicts.length) return { ...plan, state: 'version-conflict' };
  if (!missing.size) return { ...plan, state: 'packages-present' };
  try {
    const result = await run(
      APT,
      [
        '-s',
        '--no-upgrade',
        '--no-remove',
        '--no-install-recommends',
        'install',
        ...required.map(([name]) => name),
      ],
      {
        timeout: 45000,
        maxBuffer: LIMIT,
        outputLimit: LIMIT,
        env: { ...process.env, LC_ALL: 'C' },
      },
    );
    const preview = result.output.length < LIMIT ? result.output : null;
    const selected = result.exit === 0 && preview !== null ? selectedPlan(preview, missing) : null;
    return {
      ...plan,
      preview,
      state: selected ? 'preview-ready' : 'review-required',
      selectedVersions: selected ? { ...present, ...Object.fromEntries(selected) } : present,
    };
  } catch {
    return { ...plan, state: 'review-required' };
  }
}

/** Apply only the reviewed missing packages, using exact versions and a fresh
 * solver check. Caller owns the existing host mutation boundary, and must
 * reconcile uncertain execution before retry. This does not activate hosting.
 */
export async function prepareHostingHostPackages(
  reviewed: { missingPython: readonly string[]; selectedVersions: Record<string, string> },
  run: Exec = executeFixed,
): Promise<HostPackagePlan> {
  const current = await planHostingHostPackages(run);
  if (current.state === 'packages-present') return current;
  if (current.state !== 'preview-ready') throw new Error('Hosting package plan needs review');
  const same = (left: string[], right: readonly string[]) =>
    left.length === right.length && left.every((name, i) => name === right[i]);
  if (
    !same(current.missingPython, reviewed.missingPython) ||
    !same(
      Object.keys(current.selectedVersions).sort(),
      Object.keys(reviewed.selectedVersions).sort(),
    ) ||
    Object.entries(current.selectedVersions).some(
      ([name, version]) => reviewed.selectedVersions[name] !== version,
    )
  )
    throw new Error('Reviewed hosting package plan changed');

  const missing = new Map(
    current.missingPython.map((name) => [name, [current.selectedVersions[name]!]]),
  );
  const args = [
    '--no-upgrade',
    '--no-remove',
    '--no-install-recommends',
    'install',
    ...[...missing].map(([name, versions]) => name + '=' + versions[0]),
  ];
  const options = {
    timeout: 45000,
    maxBuffer: LIMIT,
    outputLimit: LIMIT,
    env: { ...process.env, LC_ALL: 'C' },
  };
  const simulation = await run(APT, ['-s', ...args], options);
  if (
    simulation.exit !== 0 ||
    simulation.output.length >= LIMIT ||
    !selectedPlan(simulation.output, missing)
  )
    throw new Error('Exact hosting package plan changed');
  // No automatic package index refresh, upgrade, removal, or retry.
  const applied = await run(APT, ['-y', ...args], { ...options, timeout: 600000 });
  if (applied.exit !== 0) throw new Error('Hosting package preparation requires reconciliation');
  const observed = await planHostingHostPackages(run);
  if (
    observed.state !== 'packages-present' ||
    Object.entries(current.selectedVersions).some(
      ([name, version]) => observed.selectedVersions[name] !== version,
    )
  )
    throw new Error('Hosting package preparation not confirmed');
  return observed;
}
