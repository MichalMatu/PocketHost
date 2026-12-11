type Dict = Record<string, unknown>;

function object(value: unknown): Dict | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Dict) : null;
}

const PACKAGE = /^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/;
const COMMAND = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const SCRIPT = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,79}$/;
const ARG = /^[A-Za-z0-9_./:-]+$/;

/** Suggest only commands required by a narrow, fully resolved npm build script.
 * The pinned lock supplies bin declarations, not permission to execute them.
 * Any ambiguous or unfamiliar script needs manual review instead.
 */
export function suggestPythonFrontendCommands(
  manifest: unknown,
  lockfile: unknown,
): Record<string, string> | null {
  const pkg = object(manifest);
  const scripts = object(pkg?.scripts);
  const lock = object(lockfile);
  const packages = object(lock?.packages);
  if (!pkg || !scripts || !packages || ![2, 3].includes(Number(lock?.lockfileVersion))) return null;

  const direct = new Set([
    ...Object.keys(object(pkg.dependencies) ?? {}),
    ...Object.keys(object(pkg.devDependencies) ?? {}),
  ]);
  const bins = new Map<string, Set<string>>();
  for (const [location, raw] of Object.entries(packages)) {
    if (!location.startsWith('node_modules/')) continue;
    const name = location.slice('node_modules/'.length);
    if (!PACKAGE.test(name)) continue;
    const entry = object(raw);
    if (!entry || entry.link === true || (entry.name !== undefined && entry.name !== name)) continue;
    const declared =
      typeof entry.bin === 'string'
        ? { [name.split('/').at(-1)!]: entry.bin }
        : object(entry.bin);
    if (!declared) continue;
    for (const [command, target] of Object.entries(declared)) {
      if (!COMMAND.test(command) || typeof target !== 'string' || !target) continue;
      const owners = bins.get(command) ?? new Set<string>();
      owners.add(name);
      bins.set(command, owners);
    }
  }

  const result = new Map<string, string>();
  const visiting = new Set<string>();
  const done = new Set<string>();
  let segments = 0;
  function resolve(name: string): boolean {
    if (done.has(name)) return true;
    if (visiting.has(name) || visiting.size >= 8 || !Object.hasOwn(scripts!, name)) return false;
    const script = scripts![name];
    if (typeof script !== 'string' || !script.trim() || script.length > 4096) return false;
    visiting.add(name);
    for (const segment of script.split('&&')) {
      if (++segments > 32) return false;
      const words = segment.trim().split(/\s+/);
      if (words.some((word) => !ARG.test(word))) return false;
      const [command, ...args] = words;
      if (command === 'npm') {
        if (
          args.length !== 2 ||
          args[0] !== 'run' ||
          !SCRIPT.test(args[1]!) ||
          !resolve(args[1]!)
        )
          return false;
        continue;
      }
      const owners = bins.get(command!);
      if (!owners || owners.size !== 1) return false;
      const owner = [...owners][0]!;
      if (!direct.has(owner)) return false;
      result.set(command!, owner);
    }
    visiting.delete(name);
    done.add(name);
    return true;
  }
  return resolve('build') && result.size > 0
    ? Object.fromEntries([...result].sort(([a], [b]) => a.localeCompare(b)))
    : null;
}
