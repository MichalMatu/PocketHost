import { reviewPythonHttpSelection } from '../../shared/python-runtime-selection.ts';

const CONFIG_FILES = [
  'config.py',
  'settings.py',
  'app/config.py',
  'app/main.py',
  'app/http/dispatch.py',
  'backend/config.py',
  'backend/main.py',
  'backend/app/config.py',
  'backend/app/main.py',
  'backend/app/core/config.py',
];

/** Read only bounded conventional files from the exact selected source tree. */
export function pythonHttpHintPaths(entrypoint: string): string[] {
  return [...new Set([entrypoint, ...CONFIG_FILES])];
}

const assignment =
  /^\s*[A-Za-z_]\w*\s*=\s*(?:int\(\s*)?os\.(?:getenv|environ\.get)\(\s*(['"])([A-Z][A-Z0-9_]{0,63})\1\s*[,)]/;
const decorator =
  /^\s*@[A-Za-z_]\w*\.get\(\s*(['"])(\/[A-Za-z0-9_/-]*)\1\s*[,)]/;
const dispatch =
  /^\s*(['"])(\/[A-Za-z0-9_/-]*)\1\s*:\s*lambda\b[^#]*\bhandle_readiness\(/;
const ready = /(?:^|\/)(?:ready|readiness)$/;
const health = /(?:^|\/)(?:health|healthz)$/;

function prefix(name: string, suffix: string): string | null {
  if (name === suffix) return '';
  return name.endsWith('_' + suffix) ? name.slice(0, -suffix.length) : null;
}

/** Narrow, editable hints, never a proof of runtime behavior. Ignore unfamiliar
 * syntax, ambiguous variables and routes. No source execution or returned values.
 */
export function suggestPythonHttpSettings(sources: readonly string[]) {
  const hosts = new Set<string>();
  const ports = new Set<string>();
  const routes = new Set<string>();
  for (const source of sources) {
    // Drop triple-quoted strings and full-line comments before matching.
    const code = source.replace(/"""[\s\S]*?"""|'''[\s\S]*?'''/g, '');
    for (const line of code.split(/\r?\n/)) {
      if (line.trimStart().startsWith('#')) continue;
      const name = assignment.exec(line)?.[2];
      if (name && prefix(name, 'HOST') !== null) hosts.add(name);
      if (name && prefix(name, 'PORT') !== null) ports.add(name);
      const route = decorator.exec(line)?.[2] ?? dispatch.exec(line)?.[2];
      if (route && (ready.test(route) || health.test(route))) routes.add(route);
    }
  }
  const [hostEnvironment] = hosts;
  const [portEnvironment] = ports;
  if (
    hosts.size !== 1 ||
    ports.size !== 1 ||
    !hostEnvironment ||
    !portEnvironment ||
    prefix(hostEnvironment, 'HOST') !== prefix(portEnvironment, 'PORT')
  )
    return null;
  const explicitReady = [...routes].filter((route) => ready.test(route));
  const candidates = explicitReady.length ? explicitReady : [...routes];
  if (candidates.length !== 1) return null;
  try {
    return reviewPythonHttpSelection({
      hostEnvironment,
      portEnvironment,
      readinessPath: candidates[0],
    });
  } catch {
    return null;
  }
}
