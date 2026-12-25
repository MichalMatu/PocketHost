import {
  closeSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  statfsSync,
  writeFileSync,
} from 'node:fs';
import { executeFixed } from './termux-admin.ts';
import {
  planHostingHostPackages,
  prepareHostingHostPackages,
} from './hosting-host-prerequisites.ts';
import {
  PYTHON_PROFILE,
  PYTHON_GUEST_CLOSURE,
  pythonGuestInstallArgv,
  inspectPythonGuestInstallPlan,
  pythonProfileProbeArgv,
  inspectPythonProfileProbe,
} from './hosting-python-profile.ts';

const HOME = '/data/data/com.termux/files/home';
const PREFIX = '/data/data/com.termux/files/usr';
const STATE = HOME + '/.local/state/pockethost';
const CLAIM = STATE + '/python-profile';
const DATA = PREFIX + '/var/lib/proot-distro';
const CONFIG = 'sha256:c59f6dfd26567827bcebbcfcf10ee0c255d63f93153b1f27256309d2c4db8de5';
const PD = PREFIX + '/bin/proot-distro';

function exists(file: string): boolean {
  try {
    lstatSync(file);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

function ownedDir(file: string, privateOnly = false) {
  const s = lstatSync(file);
  if (
    !s.isDirectory() ||
    s.uid !== process.getuid?.() ||
    (privateOnly ? (s.mode & 0o777) !== 0o700 : (s.mode & 0o022) !== 0)
  )
    throw new Error('Hosting state directory is unverified');
}

function syncDirectory(file: string) {
  const fd = openSync(file, 'r');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

function put(file: string, content: string) {
  const fd = openSync(file, 'wx', 0o600);
  try {
    writeFileSync(fd, content);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  syncDirectory(file.slice(0, file.lastIndexOf('/')));
}

function readReceipt(file: string): Record<string, unknown> {
  const s = lstatSync(file);
  if (
    !s.isFile() ||
    s.uid !== process.getuid?.() ||
    s.nlink !== 1 ||
    (s.mode & 0o777) !== 0o600 ||
    s.size > 16384
  )
    throw new Error('Hosting receipt is unverified');
  const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new Error('Invalid hosting receipt');
  return data as Record<string, unknown>;
}

function hostIdentity() {
  if (
    process.platform !== 'android' ||
    process.arch !== 'arm64' ||
    process.env.HOME !== HOME ||
    process.env.PREFIX !== PREFIX ||
    !process.getuid?.()
  )
    throw new Error('Official ARM64 Termux required');
  for (const dir of [HOME, HOME + '/.local', HOME + '/.local/state', STATE]) ownedDir(dir);
}

async function command(program: string, args: string[], timeout = 45000) {
  const result = await executeFixed(program, args, {
    timeout,
    maxBuffer: 192000,
    outputLimit: 185000,
    env: { ...process.env, LC_ALL: 'C', PD_FORCE_NO_COLORS: 'true' },
  });
  if (result.exit !== 0 || result.output.length >= 185000)
    throw new Error('Hosting command requires reconciliation');
  return result.output.trim();
}

const guest = (args: string[], timeout?: number) =>
  command(PD, ['login', '--isolated', PYTHON_PROFILE.name, '--', ...args], timeout);

async function guestIdentity() {
  const out = await guest([
    '/bin/sh',
    '-eu',
    '-c',
    'printf "%s\\n" "$PD_CONTAINER" "$PD_IMAGE" "$PD_IMAGE_ID"; dpkg --print-architecture; . /etc/os-release; printf "%s:%s\\n" "$ID" "$VERSION_ID"; getconf GNU_LIBC_VERSION',
  ]);
  if (
    out !==
    [PYTHON_PROFILE.name, PYTHON_PROFILE.image, CONFIG, 'arm64', 'debian:12', 'glibc 2.36'].join(
      '\n',
    )
  )
    throw new Error('Python guest identity is unverified');
}

async function inventory() {
  const rows = await guest([
    '/usr/bin/dpkg-query',
    '-W',
    '-f=${Package}\\t${db:Status-Status}\\t${Version}\\n',
  ]);
  const versions = new Map<string, string>();
  for (const line of rows.split('\n')) {
    const m = /^([a-z0-9+.-]+)\tinstalled\t([a-zA-Z0-9.+:~_-]+)$/.exec(line);
    if (!m || versions.has(m[1]!)) throw new Error('Guest inventory is unverified');
    versions.set(m[1]!, m[2]!);
  }
  if (await guest(['/usr/bin/dpkg', '--audit']))
    throw new Error('Guest dpkg requires reconciliation');
  return versions;
}

function verifyClosure(versions: Map<string, string>) {
  for (const [name, version] of Object.entries(PYTHON_GUEST_CLOSURE))
    if (versions.get(name) !== version) throw new Error('Guest package versions changed');
}

const smoke = [
  'import json, tempfile, pathlib, subprocess, sys, sqlite3, ssl',
  'with tempfile.TemporaryDirectory(prefix="pockethost-runtime-smoke-") as directory:',
  ' p=pathlib.Path(directory)',
  ' subprocess.run([sys.executable,"-m","venv","--copies",str(p/"venv")],check=True,timeout=100)',
  ' py=str(p/"venv/bin/python")',
  ' subprocess.run([py,"-I","-m","pip","check"],check=True,timeout=30)',
  ' subprocess.run([py,"-I","-B","-c","import sqlite3, ssl; assert ssl.create_default_context().cert_store_stats()[\'x509_ca\']>0; c=sqlite3.connect(\':memory:\'); assert c.execute(\'select 42\').fetchone()==(42,)"],check=True,timeout=30)',
  ' print("pockethost-runtime-ok")',
].join('\n');

/** Called only inside the existing serialized mutation boundary or cold bootstrap.
 * Unknown/partial profiles are never adopted, deleted, or retried automatically.
 */
export async function prepareHostingRuntime(reviewed: {
  missingPython: readonly string[];
  selectedVersions: Record<string, string>;
}): Promise<{ state: 'runtime-qualified'; profile: string }> {
  hostIdentity();
  const qualified = CLAIM + '/runtime-qualified.json';
  // A bootstrap interrupted after rootfs creation but before guest package
  // installation leaves creation/rootfs receipts and no qualified receipt.
  // Resume that exact owned state instead of demanding a fresh device.
  let resumed = false;
  if (exists(CLAIM) && !exists(qualified)) {
    ownedDir(CLAIM, true);
    const creation = readReceipt(CLAIM + '/creation-claim.json');
    const rootfs = readReceipt(CLAIM + '/rootfs-created.json');
    const record = {
      version: 1,
      profile: PYTHON_PROFILE.name,
      image: PYTHON_PROFILE.image,
      image_config_digest: CONFIG,
    };
    for (const [receipt, state] of [
      [creation, 'creating'],
      [rootfs, 'rootfs-created'],
    ] as const)
      if (
        receipt.version !== record.version ||
        receipt.profile !== record.profile ||
        receipt.image !== record.image ||
        receipt.image_config_digest !== record.image_config_digest ||
        receipt.state !== state
      )
        throw new Error('Python profile resume requires reconciliation');
    if (exists(CLAIM + '/guest-package-claim.json'))
      throw new Error('Python guest installation requires reconciliation');
    resumed = true;
  }
  if (exists(CLAIM) && !resumed) {
    ownedDir(CLAIM, true);
    const r = readReceipt(qualified);
    if (
      r.state !== 'runtime-qualified' ||
      r.profile !== PYTHON_PROFILE.name ||
      r.image !== PYTHON_PROFILE.image ||
      r.image_config_digest !== CONFIG
    )
      throw new Error('Python profile requires reconciliation');
    // No guest mutations on a previously qualified profile.
    const host = await planHostingHostPackages();
    if (host.state !== 'packages-present') throw new Error('Host packages require review');
    await guestIdentity();
    verifyClosure(await inventory());
    const probe = await command(
      PD,
      pythonProfileProbeArgv(() => ownedDir(CLAIM, true)),
    );
    if (inspectPythonProfileProbe(probe) !== 'probe-pass') throw new Error('Guest probe failed');
    return { state: 'runtime-qualified', profile: PYTHON_PROFILE.name };
  }
  if (!resumed && (exists(DATA) || exists(STATE + '/python-container')))
    throw new Error('Existing Python profile requires review');
  if (resumed && exists(STATE + '/python-container'))
    throw new Error('Existing Python profile requires review');
  const disk = statfsSync(HOME, { bigint: true });
  if (disk.bavail * disk.bsize < BigInt(PYTHON_PROFILE.minimumFreeKiB) * 1024n)
    throw new Error('Python profile requires 4 GiB free disk');
  await prepareHostingHostPackages(reviewed);
  if (!resumed && (exists(DATA) || exists(STATE + '/python-container')))
    throw new Error('Python profile appeared during preparation');
  if (!resumed) mkdirSync(CLAIM, { mode: 0o700 });
  syncDirectory(STATE);
  const record = {
    version: 1,
    profile: PYTHON_PROFILE.name,
    image: PYTHON_PROFILE.image,
    image_config_digest: CONFIG,
  };
  if (!resumed)
    put(CLAIM + '/creation-claim.json', JSON.stringify({ ...record, state: 'creating' }) + '\n');
  if (!resumed)
    await command(
    PD,
    [
      'install',
      '--name',
      PYTHON_PROFILE.name,
      '--architecture',
      PYTHON_PROFILE.architecture,
      PYTHON_PROFILE.image,
    ],
    600000,
  );
  await guestIdentity();
  if (!resumed)
    put(
      CLAIM + '/rootfs-created.json',
      JSON.stringify({ ...record, state: 'rootfs-created' }) + '\n',
    );
  const before = await inventory();
  if (Object.keys(PYTHON_GUEST_CLOSURE).some((name) => before.has(name)))
    throw new Error('Unexpected base guest package inventory');
  await guest(['/usr/bin/apt-get', '-o', 'APT::Update::Error-Mode=any', 'update'], 240000);
  if (!inspectPythonGuestInstallPlan(await guest(pythonGuestInstallArgv(true), 90000)))
    throw new Error('Guest dependency plan requires review');
  put(
    CLAIM + '/guest-package-claim.json',
    JSON.stringify({ ...record, state: 'installing' }) + '\n',
  );
  await guest(pythonGuestInstallArgv(false), 600000);
  const after = await inventory();
  verifyClosure(after);
  if (
    after.size !== before.size + Object.keys(PYTHON_GUEST_CLOSURE).length ||
    [...before].some(([name, version]) => after.get(name) !== version)
  )
    throw new Error('Guest package changes require reconciliation');
  const probe = await command(
    PD,
    pythonProfileProbeArgv(() => ownedDir(CLAIM, true)),
  );
  if (inspectPythonProfileProbe(probe) !== 'probe-pass') throw new Error('Guest probe failed');
  if (
    !(await guest(['/usr/bin/python3', '-I', '-B', '-c', smoke], 220000)).endsWith(
      'pockethost-runtime-ok',
    )
  )
    throw new Error('Guest runtime smoke failed');
  put(
    qualified,
    JSON.stringify({
      ...record,
      state: 'runtime-qualified',
      reviewed_packages: PYTHON_GUEST_CLOSURE,
    }) + '\n',
  );
  return { state: 'runtime-qualified', profile: PYTHON_PROFILE.name };
}

/** Select the qualified profile without replacing another selection or restarting services. */
export function selectPreparedPythonProfile(profile: string) {
  hostIdentity();
  ownedDir(CLAIM, true);
  const r = readReceipt(CLAIM + '/runtime-qualified.json');
  if (
    profile !== PYTHON_PROFILE.name ||
    r.profile !== profile ||
    r.state !== 'runtime-qualified' ||
    r.image !== PYTHON_PROFILE.image ||
    r.image_config_digest !== CONFIG
  )
    throw new Error('Python profile selection requires qualification');
  const marker = STATE + '/python-container';
  if (exists(marker)) {
    const s = lstatSync(marker);
    if (
      !s.isFile() ||
      s.uid !== process.getuid?.() ||
      s.nlink !== 1 ||
      (s.mode & 0o777) !== 0o600 ||
      s.size > 64 ||
      readFileSync(marker, 'utf8') !== profile + '\n'
    )
      throw new Error('Existing Python selection requires review');
    return;
  }
  put(marker, profile + '\n');
}
