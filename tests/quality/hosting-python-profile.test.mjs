import assert from 'node:assert/strict';
import test from 'node:test';
import {
  inspectPythonProfileProbe,
  inspectPythonGuestInstallPlan,
  PYTHON_GUEST_CLOSURE,
  pythonGuestInstallArgv,
  PYTHON_PROFILE,
  pythonProfileProbeArgv,
} from '../../src/modules/host/hosting-python-profile.ts';

const valid = () => ({
  os: 'debian',
  release: '12',
  architecture: 'arm64',
  libc: 'glibc 2.36',
  python: '3.11.2',
  ensurepip: '23.0.1',
  certificates: true,
  packages: Object.entries(PYTHON_PROFILE.guestPackages).map(([name, version]) => [
    name,
    'installed',
    version,
  ]),
});

test('probe requires independently attested ownership and fixed isolated guest argv', () => {
  assert.throws(
    () =>
      pythonProfileProbeArgv(() => {
        throw Error('unowned');
      }),
    /unowned/,
  );
  let called = false;
  const args = pythonProfileProbeArgv(() => {
    called = true;
  });
  assert.equal(called, true);
  assert.deepEqual(args.slice(0, 8), [
    'login',
    '--isolated',
    'pockethost-python',
    '--',
    '/usr/bin/python3',
    '-I',
    '-B',
    '-c',
  ]);
  assert.match(args[8], /dpkg-query/);
  assert.match(PYTHON_PROFILE.image, /@sha256:[a-f0-9]{64}$/);
});

test('verified guest metadata is probe-pass, not sufficient for activation', () => {
  assert.equal(inspectPythonProfileProbe(JSON.stringify(valid())), 'probe-pass');
});

test('unexpected guest identity, missing interpreter dependencies or invalid output fail closed', () => {
  for (const change of [
    { os: 'ubuntu' },
    { release: '13' },
    { architecture: 'amd64' },
    { libc: 'glibc 2.39' },
    { python: '3.12.0' },
    { ensurepip: '' },
    { certificates: false },
    { packages: valid().packages.slice(1) },
    { packages: [...valid().packages, valid().packages[0]] },
    {
      packages: valid().packages.map(([name, status, version]) => [
        name,
        name === 'python3' ? 'unpacked' : status,
        version,
      ]),
    },
  ]) {
    assert.equal(
      inspectPythonProfileProbe(JSON.stringify({ ...valid(), ...change })),
      'review-required',
    );
  }
  for (const output of ['', '{}', 'warning\n' + JSON.stringify(valid()), 'x'.repeat(8193)]) {
    assert.equal(inspectPythonProfileProbe(output), 'review-required');
  }
});

const guestPlan = [
  '0 upgraded, 30 newly installed, 0 to remove and 16 not upgraded.',
  ...Object.entries(PYTHON_GUEST_CLOSURE).flatMap(([name, version]) => [
    'Inst ' + name + ' (' + version + ' Debian [arm64])',
    'Conf ' + name + ' (' + version + ' Debian [arm64])',
  ]),
].join('\n');

test('guest install uses only qualified pins and identical preview and apply options', () => {
  const simulated = pythonGuestInstallArgv(true);
  const applied = pythonGuestInstallArgv(false);
  assert.equal(simulated[4], '-s');
  assert.equal(applied[4], '-y');
  assert.deepEqual(simulated.slice(5), applied.slice(5));
  assert.deepEqual(applied.slice(-3), [
    'python3=3.11.2-1+b1',
    'python3-venv=3.11.2-1+b1',
    'ca-certificates=20250419~deb12u2',
  ]);
  assert.equal(inspectPythonGuestInstallPlan(guestPlan), true);
});

test('unexpected guest dependency plan or partial configuration is rejected', () => {
  for (const output of [
    guestPlan.replace('0 upgraded', '1 upgraded'),
    guestPlan.replace('30 newly installed', '29 newly installed'),
    guestPlan.replace(/^Inst.*\n/m, ''),
    guestPlan.replace(/^Conf.*\n/m, ''),
    guestPlan.replace(/^(Inst \S+ \()\S+/m, '$1unreviewed'),
    guestPlan + '\nRemv libc6 [2.36]',
    guestPlan + '\nConf foreign (1 Debian [arm64])',
    guestPlan + '\n1 not fully installed or removed',
  ]) {
    assert.equal(inspectPythonGuestInstallPlan(output), false);
  }
});
