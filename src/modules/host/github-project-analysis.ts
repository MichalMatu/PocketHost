import { parseNodeDirectEntrypoint } from '../../shared/node-dependency-plan.ts';
import { hasPythonRootSourceMarkers } from '../../shared/python-source-plan.ts';

const NAME = /^[a-zA-Z0-9@/_.-]{1,214}$/;

type Dependency = { name: string; version: string; kind: 'runtime' | 'development' };

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('invalid-project-manifest');
  return value as Record<string, unknown>;
}

function optionalText(value: unknown, maximum: number): string | null {
  if (value === undefined) return null;
  if (typeof value !== 'string' || value.length > maximum) throw Error('invalid-project-manifest');
  return value;
}

function dependencies(value: unknown, kind: Dependency['kind']): Dependency[] {
  if (value === undefined) return [];
  const entries = Object.entries(record(value));
  if (entries.length > 500) throw Error('project-dependency-limit');
  return entries.map(([name, version]) => {
    if (!NAME.test(name) || typeof version !== 'string' || !version || version.length > 512)
      throw Error('invalid-project-dependency');
    return { name, version, kind };
  });
}

/** Read-only analysis: these observations never authorize installation or execution. */
export function analyzeProjectManifest(markers: readonly string[], manifest: unknown) {
  const hasNode = markers.includes('package.json');
  const hasStatic = markers.includes('index.html');
  const hasPython = hasPythonRootSourceMarkers(markers);
  const type = hasNode ? 'node' : hasStatic ? 'static' : hasPython ? 'python' : 'unknown';
  const pkg = hasNode ? record(manifest) : {};
  const scripts = pkg.scripts === undefined ? {} : record(pkg.scripts);
  const engines = pkg.engines === undefined ? {} : record(pkg.engines);
  const locks = ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock'].filter((name) =>
    markers.includes(name),
  );
  const declaredManager = optionalText(pkg.packageManager, 128);
  const packageManager = declaredManager
    ? declaredManager.split('@')[0] || 'unknown'
    : locks.length > 1
      ? 'ambiguous'
      : locks[0] === 'package-lock.json'
        ? 'npm'
        : locks[0] === 'pnpm-lock.yaml'
          ? 'pnpm'
          : locks[0] === 'yarn.lock'
            ? 'yarn'
            : hasNode
              ? 'unknown'
              : null;
  const start = optionalText(scripts.start, 1024);
  const build = optionalText(scripts.build, 1024);
  const blockers: string[] = [];
  if (type === 'node') {
    if (packageManager !== 'npm' || locks.length !== 1) blockers.push('npm-lockfile-required');
    if (!markers.includes('package-lock.json') && !blockers.includes('npm-lockfile-required'))
      blockers.push('npm-lockfile-required');
    const entrypoint = parseNodeDirectEntrypoint(start);
    if (!entrypoint || !markers.includes(entrypoint))
      blockers.push('pockethost-entrypoint-required');
  } else if (type === 'python' || type === 'unknown') {
    blockers.push('unsupported-project-type');
  }
  const requirements = [
    ...dependencies(pkg.dependencies, 'runtime'),
    ...dependencies(pkg.devDependencies, 'development'),
  ];
  if (requirements.length > 500) throw Error('project-dependency-limit');
  return {
    type,
    name: optionalText(pkg.name, 214),
    packageManager,
    declaredManager,
    locks,
    nodeEngine: optionalText(engines.node, 256),
    start,
    build,
    requirements,
    environmentExample: markers.includes('.env.example'),
    blockers,
  };
}
