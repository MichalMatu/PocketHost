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
