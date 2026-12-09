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

/**
 * Suggest source settings from regular-file paths relative to a selected,
 * pinned repository directory. Never executes source, proves HTTP support,
 * validates dependencies or grants permission to install or deploy.
 */
export function suggestPythonSourcePlan(
  regularFiles: readonly string[],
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
  if (files.has('package.json')) issues.push('root-package-review-required');

  return { entrypoints, entrypoint, requirementsFiles, requirementsFile, frontend, issues };
}
