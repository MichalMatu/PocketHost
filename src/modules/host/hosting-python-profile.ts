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
