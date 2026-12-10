import path from 'node:path';
import { lstatSync, realpathSync } from 'node:fs';
import { buildPythonLaunchPlan, type PythonLaunchPlan } from './python-launch-plan.ts';
import { checkedDirectory, privateText } from './node-runit-storage.ts';
import { runPythonForeground } from './python-foreground.ts';

const PREFIX = '/data/data/com.termux/files/usr';
const GUEST_ENV = '/mnt/pockethost-launch-env.json';
const ENV_WRAPPER =
  'import json, os, sys; values=json.load(open(sys.argv[1])); ' +
  'env=dict(os.environ); env.update(values); os.execve(sys.argv[2], sys.argv[2:], env)';

type LaunchSpec = Parameters<typeof buildPythonLaunchPlan>[0];

export interface PythonReleaseLaunchSpec extends LaunchSpec {
  environmentFile: string;
}

function readEnvironment(filename: string): Record<string, string> {
  if (
    !path.isAbsolute(filename) ||
    realpathSync(filename) !== filename ||
    /[:\r\n\0]/.test(filename)
  )
    throw new Error('Expected canonical private Python environment file');
  const raw: unknown = JSON.parse(privateText(filename, 65536));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new Error('Invalid Python application environment');
  const entries = Object.entries(raw);
  if (
    entries.length > 64 ||
    entries.some(
      ([name, value]) =>
        !/^[A-Z][A-Z0-9_]{0,63}$/.test(name) ||
        typeof value !== 'string' ||
        value.length > 4096 ||
        value.includes('\0'),
    )
  )
    throw new Error('Invalid Python application environment entry');
  return Object.fromEntries(entries) as Record<string, string>;
}

/** Internal adapter: release, guest profile, data root and private settings must
 * already be attested by the owning project. No process discovery or adoption.
 */
export function resolvePythonReleaseLaunch(spec: PythonReleaseLaunchSpec): PythonLaunchPlan {
  checkedDirectory(spec.sourceRoot);
  checkedDirectory(spec.venvRoot);
  checkedDirectory(spec.dataRoot);
  const plan = buildPythonLaunchPlan(spec);
  const settings = readEnvironment(spec.environmentFile);
  const protectedNames = new Set([
    'PATH',
    'HOME',
    'PREFIX',
    'TMPDIR',
    'LD_LIBRARY_PATH',
    'LD_PRELOAD',
    'PYTHONHOME',
    'PYTHONPATH',
    'PYTHONDONTWRITEBYTECODE',
    spec.http.hostEnvironment,
    spec.http.portEnvironment,
    ...(spec.data.layout === 'environment'
      ? spec.data.bindings.map((binding) => binding.environment)
      : []),
  ]);
  if (Object.keys(settings).some((name) => protectedNames.has(name)))
    throw new Error('Application environment conflicts with managed runtime settings');

  const host = {
    PATH: PREFIX + '/bin',
    HOME: spec.sourceRoot,
    PREFIX,
    TMPDIR: PREFIX + '/tmp',
    LD_LIBRARY_PATH: PREFIX + '/lib',
  };
  if (spec.runtime.profile === 'termux-native') {
    plan.environment = { ...host, ...settings, ...plan.environment };
    return plan;
  }
  // The host-side file contains only explicitly reviewed application settings.
  // PRoot receives its path, never the values in process arguments.
  const separator = plan.args.indexOf('--');
  if (separator < 2 || plan.args[separator - 1] !== spec.container)
    throw new Error('Invalid guest launch plan');
  const guestCommand = plan.args.slice(separator + 1);
  plan.args = [
    ...plan.args.slice(0, separator - 1),
    '--bind',
    spec.environmentFile + ':' + GUEST_ENV,
    spec.container,
    '--',
    '/usr/bin/python3',
    '-I',
    '-B',
    '-c',
    ENV_WRAPPER,
    GUEST_ENV,
    ...guestCommand,
  ];
  plan.environment = host;
  return plan;
}

/** One release-pinned launch. Runit is the only restart supervisor. */
export async function launchPythonRelease(
  spec: PythonReleaseLaunchSpec,
  marker: string,
  stop: AbortSignal,
  execute: typeof runPythonForeground = runPythonForeground,
) {
  const interpreter = lstatSync(path.join(spec.venvRoot, 'bin/python'));
  if (!interpreter.isFile() || (interpreter.mode & 0o111) === 0)
    throw new Error('Prepared Python interpreter unavailable');
  return execute(resolvePythonReleaseLaunch(spec), marker, stop);
}
