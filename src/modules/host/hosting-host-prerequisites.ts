import { executeFixed, type Exec } from './termux-admin.ts';
import { readInstalledTermuxPackageEvidence } from './termux-package-catalog.ts';

/** Qualified host packages for the Debian ARM64 profile. Versions come from
 * PYTHON_HOSTING_PLAN.md; a different version needs explicit requalification.
 * This is package evidence, not proof of a functioning Python guest. */
export const PYTHON_HOST_PACKAGES = {
  proot: '5.1.107.104',
  'proot-distro': '5.11.0',
  'libandroid-shmem': '0.7',
  libtalloc: '2.5.0',
} as const;

const BASE = ['git', 'curl', 'python', 'python-pip', 'termux-services'] as const;
const APT = '/data/data/com.termux/files/usr/bin/apt-get';
const LIMIT = 64000;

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
  preview: string | null;
};

function matchesPlan(output: string, missing: Map<string, string>): boolean {
  const lines = output.split(/\r?\n/);
  const summary = lines.filter((line) => /^\d+ upgraded, \d+ newly installed, \d+ to remove\b/.test(line));
  if (summary.length !== 1) return false;
  const counts = /^0 upgraded, (\d+) newly installed, 0 to remove(?:\s|$)/.exec(summary[0]!);
  if (!counts || Number(counts[1]) !== missing.size) return false;
  const observed = new Set<string>();
  for (const line of lines) {
    if (/^(?:Remv|Purg)\s/.test(line) || /^[1-9]\d* not fully installed or removed/.test(line))
      return false;
    if (/^Conf\s/.test(line)) {
      const match = /^Conf ([a-z0-9+.-]+) \(([^\s)]+)(?:\s|\))/.exec(line);
      if (!match || missing.get(match[1]!) !== match[2]) return false;
      continue;
    }
    if (!/^Inst\s/.test(line)) continue;
    // A previous installed version in square brackets means an upgrade/downgrade.
    const match = /^Inst ([a-z0-9+.-]+) \(([^\s)]+)(?:\s|\))/.exec(line);
    if (!match || missing.get(match[1]!) !== match[2] || observed.has(match[1]!))
      return false;
    observed.add(match[1]!);
  }
  return observed.size === missing.size;
}

/** One read-only plan for installer and existing-install repair. Reuse dpkg
 * evidence and the native APT solver; never refresh indexes, install packages,
 * switch access modes or infer guest readiness from this result. */
export async function planHostingHostPackages(run: Exec = executeFixed): Promise<HostPackagePlan> {
  const unavailable: HostPackagePlan = {
    state: 'unavailable',
    missingBase: [],
    missingPython: [],
    versionConflicts: [],
    preview: null,
  };
  const evidence = await readInstalledTermuxPackageEvidence(run);
  if (evidence.state !== 'available') return unavailable;
  const installed = new Map(evidence.packages.map((pkg) => [pkg.name, pkg.version]));
  const missingBase: string[] = BASE.filter((name) => !installed.has(name));
  if (!installed.has('nodejs') && !installed.has('nodejs-lts')) missingBase.push('nodejs');
  const required = Object.entries(PYTHON_HOST_PACKAGES);
  const missing = new Map(required.filter(([name]) => !installed.has(name)));
  const versionConflicts = required
    .filter(([name, version]) => installed.has(name) && installed.get(name) !== version)
    .map(([name]) => name);
  const plan: HostPackagePlan = {
    ...unavailable,
    missingBase,
    missingPython: [...missing.keys()],
    versionConflicts,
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
        ...required.map(([name, version]) => name + '=' + version),
      ],
      { timeout: 45000, maxBuffer: LIMIT, outputLimit: LIMIT, env: { ...process.env, LC_ALL: 'C' } },
    );
    const preview = result.output.length < LIMIT ? result.output : null;
    return {
      ...plan,
      preview,
      state:
        result.exit === 0 && preview !== null && matchesPlan(preview, missing)
          ? 'preview-ready'
          : 'review-required',
    };
  } catch {
    return { ...plan, state: 'review-required' };
  }
}
