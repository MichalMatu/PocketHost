import assert from 'node:assert/strict';
import test from 'node:test';
import {
  planHostingHostPackages,
  prepareHostingHostPackages,
  PYTHON_HOST_PACKAGES,
  STANDARD_HOST_TOOLS,
  verifyStandardHostTools,
  planStandardHostTools,
  prepareStandardHostTools,
} from '../../src/modules/host/hosting-host-prerequisites.ts';

const base = ['git', 'curl', 'python', 'python-pip', 'termux-services', 'nodejs'];
const installed = Object.entries(PYTHON_HOST_PACKAGES).map(([name, versions]) => [
  name,
  versions[0],
]);
const inventory = (rows = []) =>
  [...base.map((name) => [name, '1']), ...rows]
    .map(([name, version]) => name + '\tinstalled\t' + version)
    .join('\n');
const preview = [
  '0 upgraded, 1 newly installed, 0 to remove and 0 not upgraded.',
  'Inst proot (5.1.107.104 Termux [aarch64])',
  'Conf proot (5.1.107.104 Termux [aarch64])',
].join('\n');
const missingProot = installed.filter(([name]) => name !== 'proot');

test('installed packages are not proof of guest readiness; no redundant apt operation', async () => {
  const calls = [];
  const result = await planHostingHostPackages(async (binary) => {
    calls.push(binary);
    return { exit: 0, output: inventory(installed) };
  });
  assert.equal(result.state, 'packages-present');
  assert.deepEqual(result.missingPython, []);
  assert.equal(calls.length, 1);
});

test('missing Python host prerequisites use one fixed read-only APT preview and capture exact versions', async () => {
  const calls = [];
  const result = await planHostingHostPackages(async (binary, args) => {
    calls.push([binary, args]);
    return { exit: 0, output: calls.length === 1 ? inventory(missingProot) : preview };
  });
  assert.equal(result.state, 'preview-ready');
  assert.deepEqual(result.missingPython, ['proot']);
  assert.deepEqual(result.selectedVersions, Object.fromEntries(installed));
  assert.deepEqual(calls[1], [
    '/data/data/com.termux/files/usr/bin/apt-get',
    [
      '-s',
      '--no-upgrade',
      '--no-remove',
      '--no-install-recommends',
      'install',
      ...installed.map(([name]) => name),
    ],
  ]);
});

test('package evidence or baseline mismatch blocks preview', async () => {
  for (const [output, expected] of [
    ['malformed', 'unavailable'],
    ['curl\tinstalled\t1', 'base-incomplete'],
    [inventory([...missingProot, ['proot', '9']]), 'version-conflict'],
  ]) {
    let calls = 0;
    const result = await planHostingHostPackages(async () => {
      calls++;
      return { exit: 0, output };
    });
    assert.equal(result.state, expected);
    assert.equal(calls, 1);
  }
});

test('unexpected package solver changes, failures and incomplete plans require review', async () => {
  for (const [output, exit] of [
    [preview.replace('0 upgraded', '1 upgraded'), 0],
    [preview + '\nRemv curl [1]', 0],
    [preview + '\nConf curl (1 Termux [aarch64])', 0],
    [preview.replace('Inst proot (', 'Inst proot [4] ('), 0],
    [preview.replace('5.1.107.104', '6.0'), 0],
    [preview.replace(/^Inst.*\n/m, ''), 0],
    [preview, 1],
    ['x'.repeat(64000), 0],
  ]) {
    const result = await planHostingHostPackages(async (binary) => ({
      exit: binary.endsWith('dpkg-query') ? 0 : exit,
      output: binary.endsWith('dpkg-query') ? inventory(missingProot) : output,
    }));
    assert.equal(result.state, 'review-required');
  }
});

test('reviewed current PRoot candidate is admitted but not declared guest-ready', async () => {
  const result = await planHostingHostPackages(async (binary) => ({
    exit: 0,
    output: binary.endsWith('dpkg-query')
      ? inventory(missingProot)
      : preview.replaceAll('5.1.107.104', '5.1.107.105'),
  }));
  assert.equal(result.state, 'preview-ready');
  assert.equal(result.selectedVersions.proot, '5.1.107.105');
});

test('rejects configuration mismatch or unreviewed newer versions', async () => {
  for (const output of [
    preview.replaceAll('5.1.107.104', '5.1.107.106'),
    preview.replace('Conf proot (5.1.107.104', 'Conf proot (5.1.107.105'),
    preview.replace(/^Conf.*$/m, ''),
  ]) {
    const result = await planHostingHostPackages(async (binary) => ({
      exit: 0,
      output: binary.endsWith('dpkg-query') ? inventory(missingProot) : output,
    }));
    assert.equal(result.state, 'review-required');
  }
});

test('preparation checks reviewed versions, simulates exact pins, applies once and verifies dpkg', async () => {
  const calls = [];
  const reviewed = {
    missingPython: ['proot'],
    selectedVersions: Object.fromEntries(installed),
  };
  const result = await prepareHostingHostPackages(reviewed, async (binary, args) => {
    calls.push([binary, args]);
    const output = [inventory(missingProot), preview, preview, 'installed', inventory(installed)];
    return { exit: 0, output: output[calls.length - 1] };
  });
  assert.equal(result.state, 'packages-present');
  assert.equal(calls.length, 5);
  const exact = [
    '--no-upgrade',
    '--no-remove',
    '--no-install-recommends',
    'install',
    'proot=5.1.107.104',
  ];
  assert.deepEqual(calls[2][1], ['-s', ...exact]);
  assert.deepEqual(calls[3][1], ['-y', ...exact]);
});

test('changed reviewed plan or unexpected exact solver plan never reaches apply', async () => {
  for (const change of ['review', 'solver']) {
    const calls = [];
    const reviewed = {
      missingPython: ['proot'],
      selectedVersions: Object.fromEntries(installed),
    };
    if (change === 'review') reviewed.selectedVersions.proot = '5.1.107.105';
    await assert.rejects(
      prepareHostingHostPackages(reviewed, async (binary, args) => {
        calls.push(args);
        return {
          exit: 0,
          output:
            calls.length === 1
              ? inventory(missingProot)
              : calls.length === 2
                ? preview
                : preview + '\nRemv curl [1]',
        };
      }),
      /plan changed/,
    );
    assert.equal(
      calls.some((args) => args[0] === '-y'),
      false,
    );
  }
});

test('already prepared host packages are idempotent and never cause a second install', async () => {
  let count = 0;
  const result = await prepareHostingHostPackages(
    { missingPython: [], selectedVersions: Object.fromEntries(installed) },
    async () => {
      count++;
      return { exit: 0, output: inventory(installed) };
    },
  );
  assert.equal(result.state, 'packages-present');
  assert.equal(count, 1);
});

test('an unconfirmed apply stops without automatic retry', async () => {
  let count = 0;
  await assert.rejects(
    prepareHostingHostPackages(
      { missingPython: ['proot'], selectedVersions: Object.fromEntries(installed) },
      async () => {
        count++;
        return {
          exit: 0,
          output:
            count === 1 || count === 5
              ? inventory(missingProot)
              : count === 4
                ? 'unverified'
                : preview,
        };
      },
    ),
    /not confirmed/,
  );
  assert.equal(count, 6);
});

const standardInventory = inventory([
  ...installed,
  ...STANDARD_HOST_TOOLS.map(({ package: name }) => [name, '1']),
]);

test('standard tool qualification reads dpkg, checks dependencies and launches only fixed version/help probes', async () => {
  const calls = [];
  await verifyStandardHostTools(async (binary, args) => {
    calls.push([binary.split('/').at(-1), args]);
    return {
      exit: 0,
      output: binary.endsWith('/dpkg-query')
        ? standardInventory
        : binary.endsWith('/dpkg')
          ? ''
          : 'ok',
    };
  });
  assert.deepEqual(
    calls.map(([binary]) => binary),
    ['dpkg-query', 'dpkg', 'apt-get', ...STANDARD_HOST_TOOLS.map(({ binary }) => binary)],
  );
  assert.deepEqual(calls[2][1], ['-s', 'check']);
});

test('missing standard package or broken executable prevents readiness without package mutation', async () => {
  for (const [failure, expected] of [
    ['missing', /Missing standard packages: ttyd/],
    ['audit', /Package state requires reconciliation/],
    ['dependencies', /Package dependencies require reconciliation/],
    ['abi', /Standard tool runtime failed: ttyd/],
  ]) {
    await assert.rejects(
      verifyStandardHostTools(async (binary, args) => {
        if (binary.endsWith('/dpkg-query'))
          return {
            exit: 0,
            output:
              failure === 'missing'
                ? standardInventory.replace('ttyd\tinstalled\t1\n', '')
                : standardInventory,
          };
        if (binary.endsWith('/dpkg'))
          return { exit: 0, output: failure === 'audit' ? 'half installed' : '' };
        if (binary.endsWith('/apt-get')) {
          assert.deepEqual(args, ['-s', 'check']);
          return { exit: failure === 'dependencies' ? 1 : 0, output: 'ok' };
        }
        if (binary.endsWith('/ttyd') && failure === 'abi') throw new Error('missing libssl.so.4');
        return { exit: 0, output: 'ok' };
      }),
      expected,
    );
  }
});

const standardMissing = ['restic', 'cloudflared', 'mosquitto'];
const standardClosureVersions = {
  cjson: '1.7.19',
  cloudflared: '2026.12.0',
  libmosquitto: '2.1.4-1',
  mosquitto: '2.1.4-1',
  restic: '0.20.0',
};
const standardPartial = standardInventory
  .split('\n')
  .filter((line) => !standardMissing.includes(line.split('\t')[0]))
  .join('\n');
const standardPreview = [
  '0 upgraded, 5 newly installed, 0 to remove and 16 not upgraded.',
  ...Object.entries(standardClosureVersions).map(
    ([name, version]) => 'Inst ' + name + ' (' + version + ' Termux [aarch64])',
  ),
  ...Object.entries(standardClosureVersions).map(
    ([name, version]) => 'Conf ' + name + ' (' + version + ' Termux [aarch64])',
  ),
].join('\n');

test('standard tools use the exact new-only native solver closure, including dependencies', async () => {
  const calls = [];
  const result = await planStandardHostTools(async (binary, args) => {
    calls.push([binary, args]);
    if (binary.endsWith('/dpkg-query')) return { exit: 0, output: standardPartial };
    if (binary.endsWith('/dpkg')) return { exit: 0, output: '' };
    return { exit: 0, output: args.includes('install') ? standardPreview : 'ok' };
  });
  assert.equal(result.state, 'preview-ready');
  assert.deepEqual(result.missingStandard, standardMissing);
  assert.deepEqual(result.selectedVersions, standardClosureVersions);
  assert.deepEqual(calls.at(-1)[1], [
    '-s',
    '--no-upgrade',
    '--no-remove',
    '--no-install-recommends',
    'install',
    ...standardMissing,
  ]);
});

test('standard preparation rejects changed closure, upgrades, removals and partial state', async () => {
  for (const preview of [
    standardPreview.replace('0 upgraded', '1 upgraded'),
    standardPreview.replace('0 to remove', '1 to remove'),
    standardPreview.replace('Inst restic (', 'Inst restic [0.19] ('),
    standardPreview.replace('Conf restic', 'Conf unknown'),
  ]) {
    const plan = await planStandardHostTools(async (binary, args) => {
      if (binary.endsWith('/dpkg-query')) return { exit: 0, output: standardPartial };
      if (binary.endsWith('/dpkg')) return { exit: 0, output: '' };
      return { exit: 0, output: args.includes('install') ? preview : 'ok' };
    });
    assert.equal(plan.state, 'review-required');
  }
  let applied = false;
  await assert.rejects(
    prepareStandardHostTools(
      {
        missingStandard: standardMissing,
        selectedVersions: { ...standardClosureVersions, restic: '0.19.0' },
      },
      async (binary, args) => {
        if (binary.endsWith('/dpkg-query')) return { exit: 0, output: standardPartial };
        if (binary.endsWith('/dpkg')) return { exit: 0, output: '' };
        if (args.includes('-y')) applied = true;
        return { exit: 0, output: args.includes('install') ? standardPreview : 'ok' };
      },
    ),
    /Reviewed standard package plan changed/,
  );
  assert.equal(applied, false);
});

test('standard preparation revalidates exact pins, applies once, checks readback and runtime', async () => {
  const calls = [];
  let applied = false;
  const complete =
    standardPartial +
    '\n' +
    Object.entries(standardClosureVersions)
      .map(([name, version]) => name + '\tinstalled\t' + version)
      .join('\n');
  await prepareStandardHostTools(
    {
      missingStandard: standardMissing,
      selectedVersions: standardClosureVersions,
    },
    async (binary, args) => {
      calls.push([binary, args]);
      if (binary.endsWith('/dpkg-query'))
        return { exit: 0, output: applied ? complete : standardPartial };
      if (binary.endsWith('/dpkg')) return { exit: 0, output: '' };
      if (args.includes('-y') && !args.includes('--download-only')) applied = true;
      return { exit: 0, output: args.includes('install') ? standardPreview : 'ok' };
    },
  );
  const mutations = calls.filter(
    ([, args]) => args.includes('-y') && !args.includes('--download-only'),
  );
  assert.equal(mutations.length, 1);
  assert.deepEqual(
    mutations[0][1].slice(6),
    Object.entries(standardClosureVersions).map(([name, version]) => name + '=' + version),
  );
  assert.ok(calls.some(([binary]) => binary.endsWith('/ttyd')));
});

test('only download-only 404 allows one strict refresh and retry of identical standard plan', async () => {
  for (const scenario of ['recovered', 'changed', 'repeated-404', 'other-error', 'partial-apply']) {
    let downloads = 0;
    let refreshes = 0;
    let mutations = 0;
    const complete =
      standardPartial +
      '\n' +
      Object.entries(standardClosureVersions)
        .map(([name, version]) => name + '\tinstalled\t' + version)
        .join('\n');
    const operation = prepareStandardHostTools(
      {
        missingStandard: standardMissing,
        selectedVersions: standardClosureVersions,
      },
      async (binary, args) => {
        if (binary.endsWith('/dpkg-query'))
          return { exit: 0, output: mutations ? complete : standardPartial };
        if (binary.endsWith('/dpkg')) return { exit: 0, output: '' };
        if (args.includes('update')) {
          refreshes++;
          assert.deepEqual(args, ['-o', 'APT::Update::Error-Mode=any', 'update']);
          return { exit: 0, output: 'updated' };
        }
        if (args.includes('--download-only')) {
          downloads++;
          if (scenario !== 'partial-apply' && (downloads === 1 || scenario === 'repeated-404')) {
            throw Object.assign(new Error('download failed'), {
              stderr:
                scenario === 'other-error'
                  ? 'TLS error'
                  : 'E: Failed to fetch https://mirror.invalid/archive.deb 404 Not Found',
            });
          }
          return { exit: 0, output: 'downloaded' };
        }
        if (args.includes('-y')) {
          mutations++;
          assert.ok(args.includes('--no-download'));
          if (scenario === 'partial-apply') throw new Error('dpkg interrupted');
        }
        return {
          exit: 0,
          output: args.includes('install')
            ? scenario === 'changed' && refreshes
              ? standardPreview.replaceAll('0.20.0', '0.21.0')
              : standardPreview
            : 'ok',
        };
      },
    );
    if (scenario === 'recovered') await operation;
    else await assert.rejects(operation);
    assert.equal(
      refreshes,
      ['recovered', 'changed', 'repeated-404'].includes(scenario) ? 1 : 0,
      scenario,
    );
    assert.equal(downloads, ['recovered', 'repeated-404'].includes(scenario) ? 2 : 1, scenario);
    assert.equal(mutations, ['recovered', 'partial-apply'].includes(scenario) ? 1 : 0, scenario);
  }
});
