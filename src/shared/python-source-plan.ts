export type PythonSourceIssue =
  | 'entrypoint-review-required'
  | 'requirements-review-required'
  | 'frontend-lock-review-required'
  | 'root-package-review-required';

export interface PythonSourcePlan {
  entrypoints: string[];
  entrypoint: string | null;
  requirementsFiles: string[];
  requirementsFile: string | null;
  frontend: { directory: string; npmLock: boolean } | null;
  issues: PythonSourceIssue[];
}

const ENTRYPOINTS = [
  'server.py',
  'app.py',
  'main.py',
  'backend/server.py',
  'backend/app.py',
  'backend/main.py',
];
const REQUIREMENTS = ['requirements.txt', 'backend/requirements.txt'];
const PYPROJECTS = ['pyproject.toml', 'backend/pyproject.toml'];

/** Root-directory markers suggest a review, not readiness or permission to run. */
export const PYTHON_ROOT_SOURCE_MARKERS = Object.freeze(
  [...ENTRYPOINTS, ...REQUIREMENTS, ...PYPROJECTS].filter((name) => !name.includes('/')),
);

export function hasPythonRootSourceMarkers(markers: readonly string[]): boolean {
  return PYTHON_ROOT_SOURCE_MARKERS.some((name) => markers.includes(name));
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Narrow positive evidence only; unfamiliar npm manifests still need review. */
function hasToolingOnlyRootPackage(value: unknown): boolean {
  const pkg = record(value);
  if (!pkg || pkg.private !== true) return false;
  if (Object.keys(pkg).some((key) => !['private', 'scripts', 'devDependencies'].includes(key)))
    return false;
  const scripts = record(pkg.scripts);
  const devDependencies = record(pkg.devDependencies);
  if (!scripts || !devDependencies) return false;
  const entries = Object.entries(scripts);
  return (
    entries.length > 0 &&
    entries.every(
      ([name, command]) =>
        /^(lint|test)(:[a-zA-Z0-9_-]+)*$/.test(name) &&
        typeof command === 'string' &&
        command.trim().length > 0,
    ) &&
    Object.values(devDependencies).every(
      (version) => typeof version === 'string' && version.trim().length > 0,
    )
  );
}

/**
 * Suggest source settings from regular-file paths relative to a selected,
 * pinned repository directory. Never executes source, proves HTTP support,
 * validates dependencies or grants permission to install or deploy.
 */
export function suggestPythonSourcePlan(
  regularFiles: readonly string[],
  rootPackageManifest?: unknown,
): PythonSourcePlan | null {
  const files = new Set(regularFiles);
  const entrypoints = ENTRYPOINTS.filter((name) => files.has(name));
  const requirementsFiles = REQUIREMENTS.filter((name) => files.has(name));
  if (
    !entrypoints.length &&
    !requirementsFiles.length &&
    !PYPROJECTS.some((name) => files.has(name))
  ) {
    return null;
  }

  const entrypoint = entrypoints.length === 1 ? entrypoints[0]! : null;
  const requirementsFile = requirementsFiles.length === 1 ? requirementsFiles[0]! : null;
  const frontend = files.has('frontend/package.json')
    ? {
        directory: 'frontend',
        npmLock:
          files.has('frontend/package-lock.json') &&
          !files.has('frontend/pnpm-lock.yaml') &&
          !files.has('frontend/yarn.lock'),
      }
    : null;
  const issues: PythonSourceIssue[] = [];
  if (entrypoint === null) issues.push('entrypoint-review-required');
  if (requirementsFile === null) issues.push('requirements-review-required');
  if (frontend && !frontend.npmLock) issues.push('frontend-lock-review-required');
  if (files.has('package.json') && !hasToolingOnlyRootPackage(rootPackageManifest))
    issues.push('root-package-review-required');

  return { entrypoints, entrypoint, requirementsFiles, requirementsFile, frontend, issues };
}

export interface PythonSourceSelection {
  entrypoint: string;
  requirementsFile: string | null;
  frontendDirectory: string | null;
}

function relativeSourcePath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 512 &&
    !value.includes('\\') &&
    ![...value].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) &&
    value.split('/').every((part) => part !== '' && part !== '.' && part !== '..')
  );
}

/**
 * Check an explicitly selected source configuration against a pinned listing.
 * Null means explicitly omitted, not that dependencies or build are unnecessary.
 * This is selection validation only, not runtime or filesystem attestation.
 */
export function reviewPythonSourceSelection(
  regularFiles: readonly string[],
  selection: unknown,
): PythonSourceSelection {
  const config = record(selection);
  if (!config) throw new RangeError('Invalid Python source selection');
  const files = new Set(regularFiles);
  const { entrypoint, requirementsFile, frontendDirectory } = config;

  if (!relativeSourcePath(entrypoint) || !entrypoint.endsWith('.py') || !files.has(entrypoint))
    throw new RangeError('Select a Python entrypoint from the reviewed source');
  if (
    requirementsFile !== null &&
    (!relativeSourcePath(requirementsFile) ||
      !requirementsFile.endsWith('.txt') ||
      !files.has(requirementsFile))
  )
    throw new RangeError('Select a requirements file or explicitly omit it');

  if (frontendDirectory !== null) {
    if (frontendDirectory !== '.' && !relativeSourcePath(frontendDirectory))
      throw new RangeError('Select a frontend directory or explicitly omit it');
    const prefix = frontendDirectory === '.' ? '' : frontendDirectory + '/';
    if (
      !files.has(prefix + 'package.json') ||
      !files.has(prefix + 'package-lock.json') ||
      files.has(prefix + 'pnpm-lock.yaml') ||
      files.has(prefix + 'yarn.lock')
    )
      throw new RangeError('Selected frontend requires an unambiguous npm manifest and lockfile');
  }

  return { entrypoint, requirementsFile, frontendDirectory };
}
