import type { PythonHttpSelection, PythonRuntimeProfile } from './python-runtime-selection.ts';

export interface PythonDataBinding {
  environment: string;
  path: string;
  format: 'path' | 'sqlite-url';
}

export type PythonDataSelection =
  | { layout: 'environment'; bindings: PythonDataBinding[] }
  | { layout: 'persistent-working-root'; paths: string[] };

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new RangeError('Invalid Python data configuration');
  return value as Record<string, unknown>;
}

function dataPath(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.length > 512 ||
    !value
      .split('/')
      .every((part) => /^[A-Za-z0-9._-]+$/.test(part) && part !== '.' && part !== '..')
  )
    throw new RangeError('Select a relative project data path');
  return value;
}

function boundedList(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length > 32)
    throw new RangeError('Select a bounded list of project data paths');
  return value;
}

/** Pure declaration. A host adapter must separately attest and provision owned paths. */
export function reviewPythonDataSelection(
  regularFiles: readonly string[],
  profile: PythonRuntimeProfile,
  http: PythonHttpSelection,
  selection: unknown,
): PythonDataSelection {
  const config = object(selection);
  if (config.layout === 'environment') {
    const names = new Set([http.hostEnvironment, http.portEnvironment]);
    const bindings = boundedList(config.bindings).map((value): PythonDataBinding => {
      const { environment, path, format } = object(value);
      if (
        typeof environment !== 'string' ||
        !/^[A-Z][A-Z0-9_]{0,63}$/.test(environment) ||
        names.has(environment) ||
        (format !== 'path' && format !== 'sqlite-url')
      )
        throw new RangeError('Select distinct data environment mappings');
      names.add(environment);
      return { environment, path: dataPath(path), format };
    });
    return { layout: 'environment', bindings };
  }

  if (config.layout !== 'persistent-working-root' || profile !== 'debian12-arm64')
    throw new RangeError('Fixed-relative data requires the qualified Debian working-root layout');
  const paths = boundedList(config.paths).map(dataPath);
  const sourceRoots = new Set(regularFiles.map((file) => file.split('/')[0]));
  if (
    new Set(paths).size !== paths.length ||
    paths.some((path) => sourceRoots.has(path.split('/')[0]))
  )
    throw new RangeError('Persistent working-root data overlaps a release source entry');
  return { layout: 'persistent-working-root', paths };
}
