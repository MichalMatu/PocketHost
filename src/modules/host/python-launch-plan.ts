import path from 'node:path';
import type { PythonDataSelection } from '../../shared/python-data-selection.ts';
import type {
  PythonHttpSelection,
  PythonRuntimeSelection,
} from '../../shared/python-runtime-selection.ts';

const PREFIX = '/data/data/com.termux/files/usr';
const GUEST_APP = '/mnt/pockethost-app';
const GUEST_VENV = '/mnt/pockethost-venv';
const GUEST_DATA = '/mnt/pockethost-data';

export interface PythonLaunchPlan {
  executable: string;
  args: string[];
  cwd: string;
  environment: Record<string, string>;
}

function ownedPath(value: string): string {
  if (
    !path.isAbsolute(value) ||
    value === '/' ||
    value !== path.normalize(value) ||
    value.length > 1024 ||
    /[:\n\r\0]/.test(value)
  )
    throw new RangeError('Expected a canonical owned launch path');
  return value;
}

/** Pure plan: callers must independently attest ownership, source and venv preparation. */
export function buildPythonLaunchPlan(spec: {
  runtime: PythonRuntimeSelection;
  http: PythonHttpSelection;
  data: PythonDataSelection;
  sourceRoot: string;
  venvRoot: string;
  dataRoot: string;
  sourceEntries: readonly string[];
  port: number;
  phase: 'start' | 'initialize';
  container: string;
}): PythonLaunchPlan {
  const { runtime, http, data } = spec;
  const source = ownedPath(spec.sourceRoot);
  const venv = ownedPath(spec.venvRoot);
  const persistent = ownedPath(spec.dataRoot);
  const roots = [source, venv, persistent];
  if (
    roots.some((a, i) => roots.some((b, j) => i !== j && (a === b || a.startsWith(b + '/')))) ||
    !Number.isSafeInteger(spec.port) ||
    spec.port < 1024 ||
    spec.port > 65535
  )
    throw new RangeError('Expected distinct owned source, environment and data roots and a port');
  const appArgs =
    spec.phase === 'initialize'
      ? runtime.initializationArgs
      : [runtime.source.entrypoint, ...runtime.entrypointArgs];
  if (appArgs === null || appArgs.length === 0)
    throw new RangeError('No reviewed Python initialization command');
  const guest = runtime.profile === 'debian12-arm64';
  const dataPath = guest ? GUEST_DATA : persistent;
  // -B applies only to the initial interpreter; migrations can spawn Python again.
  const mappings = [
    http.hostEnvironment,
    http.portEnvironment,
    ...(data.layout === 'environment' ? data.bindings.map((binding) => binding.environment) : []),
  ];
  if (mappings.includes('PYTHONDONTWRITEBYTECODE'))
    throw new RangeError('HTTP/data mapping conflicts with managed Python bytecode policy');
  const env: Record<string, string> = {
    PYTHONDONTWRITEBYTECODE: '1',
    [http.hostEnvironment]: '127.0.0.1',
    [http.portEnvironment]: String(spec.port),
  };
  if (data.layout === 'environment') {
    for (const binding of data.bindings) {
      const value = path.join(dataPath, binding.path);
      env[binding.environment] = binding.format === 'sqlite-url' ? 'sqlite:///' + value : value;
    }
  }
  if (!guest) {
    if (runtime.profile !== 'termux-native' || data.layout !== 'environment')
      throw new RangeError('Unsupported native data layout');
    return {
      executable: path.join(venv, 'bin/python'),
      args: ['-B', ...appArgs],
      cwd: source,
      environment: env,
    };
  }
  if (!/^[a-z][a-z0-9-]{0,62}$/.test(spec.container))
    throw new RangeError('Expected an owned Debian profile name');
  const args = ['login', '--isolated'];
  const bind = (from: string, to: string): void => {
    args.push('--bind', from + ':' + to);
  };
  if (data.layout === 'persistent-working-root') {
    const entries = spec.sourceEntries;
    const stateRoots = new Set(data.paths.map((entry) => entry.split('/')[0]));
    if (
      entries.length === 0 ||
      entries.length > 128 ||
      new Set(entries).size !== entries.length ||
      entries.some(
        (entry) =>
          !/^[A-Za-z0-9._-]+$/.test(entry) ||
          entry === '.' ||
          entry === '..' ||
          stateRoots.has(entry),
      )
    )
      throw new RangeError('Invalid or overlapping working-root source entries');
    bind(persistent, GUEST_APP);
    for (const entry of [...entries].sort()) {
      bind(path.join(source, entry), GUEST_APP + '/' + entry);
    }
  } else {
    bind(source, GUEST_APP);
    if (data.bindings.length > 0) bind(persistent, GUEST_DATA);
  }
  bind(venv, GUEST_VENV);
  args.push('--work-dir', GUEST_APP);
  for (const [name, value] of Object.entries(env)) {
    args.push('--env', name + '=' + value);
  }
  args.push(spec.container, '--', GUEST_VENV + '/bin/python', '-B', ...appArgs);
  return { executable: PREFIX + '/bin/proot-distro', args, cwd: source, environment: {} };
}
