import {
  reviewPythonSourceSelection,
  type PythonSourceSelection,
} from './python-source-plan.ts';

export type PythonRuntimeProfile = 'termux-native' | 'debian12-arm64';

export interface PythonRuntimeSelection {
  source: PythonSourceSelection;
  profile: PythonRuntimeProfile;
  guestPackages: string[];
  entrypointArgs: string[];
  initializationArgs: string[] | null;
}

export interface PythonHttpSelection {
  hostEnvironment: string;
  portEnvironment: string;
  readinessPath: string;
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new RangeError('Invalid Python configuration');
  return value as Record<string, unknown>;
}

function argumentsList(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.length > 32 ||
    value.some(
      (arg) =>
        typeof arg !== 'string' ||
        arg.length > 4096 ||
        arg.includes('\0') ||
        arg.includes('\r') ||
        arg.includes('\n'),
    )
  )
    throw new RangeError('Select a bounded Python argument list');
  return [...value] as string[];
}

/** Reviewed configuration only. No shell expansion, install or process execution. */
export function reviewPythonRuntimeSelection(
  regularFiles: readonly string[],
  selection: unknown,
): PythonRuntimeSelection {
  const config = object(selection);
  const { profile, guestPackages, entrypointArgs, initializationArgs } = config;
  if (profile !== 'termux-native' && profile !== 'debian12-arm64')
    throw new RangeError('Select a supported Python runtime profile');
  if (
    !Array.isArray(guestPackages) ||
    guestPackages.length > 32 ||
    guestPackages.some(
      (name) => typeof name !== 'string' || !/^[a-z0-9][a-z0-9+.-]{0,127}$/.test(name),
    ) ||
    new Set(guestPackages).size !== guestPackages.length ||
    (profile === 'termux-native' && guestPackages.length > 0)
  )
    throw new RangeError('Select distinct Debian guest package names for the Debian profile');
  const initialization = initializationArgs === null ? null : argumentsList(initializationArgs);
  if (initialization && initialization.length === 0)
    throw new RangeError('Select initialization arguments or explicitly omit initialization');
  return {
    source: reviewPythonSourceSelection(regularFiles, config.source),
    profile,
    guestPackages: [...guestPackages] as string[],
    entrypointArgs: argumentsList(entrypointArgs),
    initializationArgs: initialization,
  };
}

/** HTTP settings are separate from the interpreter and its execution arguments. */
export function reviewPythonHttpSelection(selection: unknown): PythonHttpSelection {
  const { hostEnvironment, portEnvironment, readinessPath } = object(selection);
  const name = /^[A-Z][A-Z0-9_]{0,63}$/;
  if (
    typeof hostEnvironment !== 'string' ||
    !name.test(hostEnvironment) ||
    typeof portEnvironment !== 'string' ||
    !name.test(portEnvironment) ||
    hostEnvironment === portEnvironment
  )
    throw new RangeError('Select distinct host and port environment variable names');
  if (
    typeof readinessPath !== 'string' ||
    readinessPath.length > 256 ||
    !/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]*$/.test(readinessPath)
  )
    throw new RangeError('Select a local HTTP readiness path');
  return { hostEnvironment, portEnvironment, readinessPath };
}
