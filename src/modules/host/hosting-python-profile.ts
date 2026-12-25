/** Existing Debian ARM64 qualification, reused by fresh install and repair.
 * Package/profile selection is not evidence that the guest can run.
 * See docs/PYTHON_HOSTING_PLAN.md. No project-specific packages belong here.
 */
export const PYTHON_PROFILE = {
  name: 'pockethost-python',
  architecture: 'aarch64',
  image: 'debian:12-slim@sha256:e67eeead736ff7bbe258ef088bff683635c561b1fcfefad0806c1df4ab49ce0e',
  arm64Manifest: 'sha256:2c7d65beae867ab7d97e2dac88cd42dc17224fe1bc8e763c350bc2ce34962a1f',
  minimumFreeKiB: 4 * 1024 * 1024,
  guestPackages: {
    python3: '3.11.2-1+b1',
    'python3-venv': '3.11.2-1+b1',
    'ca-certificates': '20250419~deb12u2',
  },
} as const;

// Fixed guest command, intended only for the independently attested owned
// profile. No install, network, guest file writes or project source execution.
const guestProbe = [
  'import ensurepip, json, os, platform, ssl, subprocess, sys, venv',
  'release = platform.freedesktop_os_release()',
  "arch = subprocess.check_output(['/usr/bin/dpkg', '--print-architecture'], text=True).strip()",
  "rows = subprocess.check_output(['/usr/bin/dpkg-query', '-W', '-f=${Package}\\t${db:Status-Status}\\t${Version}\\n', 'python3', 'python3-venv', 'ca-certificates'], text=True).splitlines()",
  'certs = ssl.get_default_verify_paths().cafile',
  "print(json.dumps(dict(os=release.get('ID'), release=release.get('VERSION_ID'), architecture=arch, libc=os.confstr('CS_GNU_LIBC_VERSION'), python=platform.python_version(), ensurepip=ensurepip.version(), certificates=bool(certs and os.path.isfile(certs)), packages=[r.split('\\t') for r in rows])))",
].join('\n');

/** Do not call login for an unknown/foreign or partially created profile.
 * The caller must attest ownership and creation provenance immediately before
 * executing this fixed plan. A successful probe is still not activation:
 * actual isolated venv creation, pip check and lifecycle evidence follow.
 */
export function pythonProfileProbeArgv(verifyOwnedProfile: () => void): string[] {
  verifyOwnedProfile();
  return [
    'login',
    '--isolated',
    PYTHON_PROFILE.name,
    '--',
    '/usr/bin/python3',
    '-I',
    '-B',
    '-c',
    guestProbe,
  ];
}

export function inspectPythonProfileProbe(output: string): 'probe-pass' | 'review-required' {
  if (!output || output.length > 8192) return 'review-required';
  try {
    const value = JSON.parse(output.trim());
    if (
      !value ||
      value.os !== 'debian' ||
      value.release !== '12' ||
      value.architecture !== 'arm64' ||
      value.libc !== 'glibc 2.36' ||
      value.python !== '3.11.2' ||
      typeof value.ensurepip !== 'string' ||
      !/^\d+\.\d+(?:\.\d+)?$/.test(value.ensurepip) ||
      value.certificates !== true ||
      !Array.isArray(value.packages)
    )
      return 'review-required';
    const rows = new Map<string, string>();
    const required = new Map<string, string>(Object.entries(PYTHON_PROFILE.guestPackages));
    for (const row of value.packages) {
      if (
        !Array.isArray(row) ||
        row.length !== 3 ||
        row[1] !== 'installed' ||
        !required.has(row[0]) ||
        required.get(row[0]) !== row[2] ||
        rows.has(row[0])
      )
        return 'review-required';
      rows.set(row[0], row[2]);
    }
    return rows.size === required.size ? 'probe-pass' : 'review-required';
  } catch {
    return 'review-required';
  }
}

/** Exact 30-package dependency closure qualified on A8, 13 December; libexpat1 deb12u6 admitted from the 25 Dec S22+ fresh-install solver plan.
 * A changed solver closure requires a new review, not a silent upgrade.
 */
export const PYTHON_GUEST_CLOSURE: Readonly<Record<string, string>> = {
  'ca-certificates': '20250419~deb12u2',
  libexpat1: '2.5.0-1+deb12u6',
  'libgssapi-krb5-2': '1.20.1-2+deb12u5',
  libk5crypto3: '1.20.1-2+deb12u5',
  libkeyutils1: '1.6.3-2',
  'libkrb5-3': '1.20.1-2+deb12u5',
  libkrb5support0: '1.20.1-2+deb12u5',
  libncursesw6: '6.4-4',
  libnsl2: '1.3.0-2',
  'libpython3-stdlib': '3.11.2-1+b1',
  'libpython3.11-minimal': '3.11.2-6+deb12u9',
  'libpython3.11-stdlib': '3.11.2-6+deb12u9',
  libreadline8: '8.2-1.3',
  'libsqlite3-0': '3.40.1-2+deb12u2',
  libssl3: '3.0.22-1~deb12u2',
  'libtirpc-common': '1.3.3+ds-1',
  libtirpc3: '1.3.3+ds-1',
  'media-types': '10.0.0',
  openssl: '3.0.22-1~deb12u2',
  python3: '3.11.2-1+b1',
  'python3-distutils': '3.11.2-3',
  'python3-lib2to3': '3.11.2-3',
  'python3-minimal': '3.11.2-1+b1',
  'python3-pip-whl': '23.0.1+dfsg-1',
  'python3-setuptools-whl': '66.1.1-1+deb12u2',
  'python3-venv': '3.11.2-1+b1',
  'python3.11': '3.11.2-6+deb12u9',
  'python3.11-minimal': '3.11.2-6+deb12u9',
  'python3.11-venv': '3.11.2-6+deb12u9',
  'readline-common': '8.2-1.3',
};

export function pythonGuestInstallArgv(simulate: boolean): string[] {
  return [
    '/usr/bin/env',
    'LC_ALL=C',
    'DEBIAN_FRONTEND=noninteractive',
    '/usr/bin/apt-get',
    simulate ? '-s' : '-y',
    '--no-upgrade',
    '--no-remove',
    '--no-install-recommends',
    'install',
    ...Object.entries(PYTHON_PROFILE.guestPackages).map(([name, version]) => name + '=' + version),
  ];
}

/** Require the same installed and configured dependency closure and zero
 * unrelated changes. Only the dedicated, owned, inactive guest may use it.
 */
export function inspectPythonGuestInstallPlan(output: string): boolean {
  if (!output || output.length >= 64000) return false;
  const lines = output.split(/\r?\n/);
  const summaries = lines.filter((line) =>
    /^\d+ upgraded, \d+ newly installed, \d+ to remove\b/.test(line),
  );
  if (
    summaries.length !== 1 ||
    !/^0 upgraded, 30 newly installed, 0 to remove\b/.test(summaries[0]!)
  )
    return false;
  const installs = new Map<string, string>();
  const configs = new Map<string, string>();
  for (const line of lines) {
    if (/^(Remv|Purg)\s|^[1-9]\d* not fully installed or removed/.test(line)) return false;
    if (!/^(Inst|Conf)\s/.test(line)) continue;
    const match = /^(Inst|Conf) ([a-z0-9+.-]+) \(([^\s)]+)(?:\s|\))/.exec(line);
    if (!match || PYTHON_GUEST_CLOSURE[match[2]!] !== match[3]!) return false;
    const target = match[1] === 'Inst' ? installs : configs;
    if (target.has(match[2]!)) return false;
    target.set(match[2]!, match[3]!);
  }
  return installs.size === 30 && configs.size === 30;
}
