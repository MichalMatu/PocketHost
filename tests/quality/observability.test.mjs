import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cpuPercentage,
  parseProcessStat,
  parseProcessRss,
  parseProcessName,
  readBatteryPercent,
  parseTermuxBatteryPercent,
  readNetworkBytes,
  readProcessInventory,
  parseInstalledPackages,
  parseNpmGlobals,
  parsePipInstalled,
  readPackageInventory,
} from '../../src/modules/host/observability-probes.ts';
import {
  readSampledProcessInventory,
  parseProcessClock,
  processCpuPercent,
} from '../../src/modules/host/process-metrics.ts';
import {
  ObservabilityHistory,
  parseObservabilityScope,
  sameProcessIdentity,
  sanitizeEvents,
} from '../../src/modules/observability/overview.ts';

const time = '2026-11-07T03:00:00.000Z';
const stat = (pid, ppid, ticks = '420') =>
  `${pid} (safe (nested) name) S ${ppid} ${Array.from({ length: 18 }, (_, i) =>
    i === 9 ? '100' : i === 10 ? '50' : i === 17 ? ticks : '0',
  ).join(' ')} 0 0`;

test('CPU delta reports actual utilization and refuses non-monotonic data', () => {
  const a = [{ times: { user: 10, nice: 0, sys: 0, idle: 90, irq: 0 } }];
  const b = [{ times: { user: 50, nice: 0, sys: 0, idle: 150, irq: 0 } }];
  assert.equal(cpuPercentage(a, b), 40);
  assert.equal(cpuPercentage(b, a), null);
  assert.equal(cpuPercentage([], []), null);
});
test('Android battery and network restrictions are explicit, not zeros', () => {
  assert.deepEqual(
    readBatteryPercent(() => '65', time),
    { state: 'ok', value: 65, observedAt: time },
  );
  assert.equal(
    readBatteryPercent(() => {
      throw { code: 'EACCES' };
    }, time).state,
    'permission-denied',
  );
  assert.equal(readBatteryPercent(() => 'unknown', time).value, null);
  const raw = 'Inter-| Receive\n face |bytes\n wlan0: 123 0 0 0 0 0 0 0 456 0 0 0 0 0 0 0';
  assert.deepEqual(readNetworkBytes(() => raw, time).value, { rxBytes: 123, txBytes: 456 });
  assert.equal(
    readNetworkBytes(() => {
      throw { code: 'EPERM' };
    }, time).state,
    'permission-denied',
  );
});
test('Termux:API battery fallback accepts only a numeric 0–100 percentage', () => {
  assert.deepEqual(parseTermuxBatteryPercent('{"percentage":88,"status":"CHARGING"}', time), {
    state: 'ok',
    value: 88,
    observedAt: time,
  });
  for (const raw of [
    'not json',
    '{}',
    '{"percentage":"88"}',
    '{"percentage":-1}',
    '{"percentage":101}',
    '{"percentage":12.5}',
    '[]',
  ]) {
    assert.deepEqual(parseTermuxBatteryPercent(raw, time), {
      state: 'unavailable',
      value: null,
      observedAt: time,
    });
  }
});
test('process stat identity requires exact PID/start ticks and hides argv/comm', () => {
  const parsed = parseProcessStat(stat(41, 1), 41);
  assert.equal(parsed?.pid, 41);
  assert.equal(parsed?.ppid, 1);
  assert.equal(parsed?.startTicks, '420');
  assert.equal(parsed?.cpuTicks, 150);
  assert.equal(parseProcessStat(stat(41, 1), 42), null);
  assert.equal(parseProcessRss('Name: hidden\nVmRSS: 2048 kB\n'), 2);
  assert.equal(parseProcessName('Name:\tnode\nVmRSS:\t2048 kB\n'), 'node');
  assert.equal(parseProcessName('Name:\tpython3\n'), 'python3');
  assert.equal(parseProcessName('Name:\t../../../secret\n'), null);
  assert.equal(parseProcessName('Name:\tname with spaces\n'), null);
  assert.equal(parseProcessName('Name:\tAAAAAAAAAAAAAAAAAAAAAAAAA\n'), null);
  assert.equal(parseProcessName('VmRSS:\t1024 kB\n'), null);
  assert.equal(
    sameProcessIdentity({ pid: 41, startTicks: '420' }, { pid: 41, startTicks: '421' }),
    false,
  );
});
test('partial process view marks only own process as self, never grants foreign ownership', () => {
  const files = new Map([
    ['/proc/41/stat', stat(41, 1)],
    ['/proc/42/stat', stat(42, 41)],
    ['/proc/41/status', 'Name:\tnode\nVmRSS: 2048 kB'],
    ['/proc/42/status', 'Name:\tpython3\nVmRSS: 1024 kB'],
  ]);
  const read = (p) => {
    if (!files.has(p)) throw { code: 'EACCES' };
    return files.get(p);
  };
  const result = readProcessInventory(() => ['41', '42', 'not-a-pid'], read, time, 42);
  assert.equal(result.state, 'ok');
  assert.equal(result.partial, true);
  assert.deepEqual(
    result.processes.map((p) => p.ownership),
    ['unverified', 'self'],
  );
  assert.deepEqual(
    result.processes.map((p) => p.name),
    ['node', 'python3'],
  );
  assert.equal(JSON.stringify(result).includes('nested'), false);
  assert.equal(
    readProcessInventory(
      () => {
        throw { code: 'EPERM' };
      },
      read,
      time,
    ).state,
    'permission-denied',
  );
});
test('package inventory uses fixed commands, marks update cache as unverified', async () => {
  assert.equal(parseInstalledPackages('safe\t1.2.3\n../evil\t1.0\n').length, 1);
  const calls = [];
  const data = await readPackageInventory((binary, args) => {
    calls.push([binary, args]);
    if (binary.endsWith('dpkg-query')) return 'curl\t8.0\n';
    if (binary.endsWith('/apt')) return 'Listing...\ncurl/stable 8.1 arm64 [upgradable from: 8.0]';
    if (binary.endsWith('/npm')) return '10.9.0';
    if (binary.endsWith('/python3')) return 'Python 3.12.2';
    return null;
  }, time);
  assert.equal(
    data.installed.some((p) => p.name === 'curl'),
    true,
  );
  assert.equal(data.updates.state, 'cached-unverified');
  assert.deepEqual(data.updates.candidates, ['curl']);
  assert.ok(
    calls.every(
      ([bin, args]) =>
        bin.startsWith('/data/data/com.termux/files/usr/bin/') && !args.includes('upgrade'),
    ),
  );
});
test('slow npm observations do not block other package probes and partial evidence is preserved', async () => {
  let completeNpm;
  const calls = [];
  const result = readPackageInventory(async (binary, args) => {
    calls.push([binary, args]);
    if (binary.endsWith('/npm') && args[0] === '--version')
      return new Promise((resolve) => (completeNpm = resolve));
    if (binary.endsWith('dpkg-query')) return 'curl\t8.0\n';
    if (binary.endsWith('/python3') && args[0] === '--version') return 'Python 3.12.2';
    return null;
  }, time);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls.filter(([binary]) => binary.endsWith('/npm')).length, 1);
  assert.ok(calls.some(([binary]) => binary.endsWith('/apt')));
  assert.ok(calls.some(([binary, args]) => binary.endsWith('/python3') && args[0] === '-m'));
  completeNpm('10.9.0');
  const data = await result;
  assert.equal(data.state, 'ok');
  assert.equal(data.updates.state, 'unknown');
  assert.ok(data.installed.some((entry) => entry.name === 'curl'));
  assert.ok(data.installed.some((entry) => entry.name === 'npm'));
});

test('aggregation retains only bounded history, synthetic values never replace unavailable', () => {
  const h = new ObservabilityHistory();
  const sample = {
    version: 1,
    mode: 'read-only',
    observedAt: time,
    host: { runtime: { totalMemoryMiB: 100, freeMemoryMiB: 40, storage: null }, services: [] },
    metrics: {
      cpuPercent: { state: 'unavailable', value: null, observedAt: time },
      batteryPercent: { state: 'unavailable', value: null, observedAt: time },
      network: { state: 'unavailable', value: null, observedAt: time },
    },
    processes: {
      state: 'unavailable',
      observedAt: time,
      partial: true,
      truncated: false,
      processes: [],
    },
    packages: {
      state: 'unavailable',
      observedAt: time,
      installed: [],
      truncated: false,
      updates: { state: 'unknown', candidates: [] },
    },
    diagnostics: { state: 'unavailable', events: [] },
  };
  for (let i = 0; i < 60; i++) h.append(sample);
  const value = h.append(sample);
  assert.equal(value.history.length, 36);
  assert.equal(value.history[0].cpuPercent, null);
  assert.equal(value.alerts.includes('CPU metric unavailable'), true);
  assert.deepEqual(
    sanitizeEvents([
      {
        timestamp: time,
        instanceId: 'owned-demo',
        code: 'manual-stop-completed',
        secret: 'DO_NOT_LEAK',
      },
    ]),
    [{ timestamp: time, instanceId: 'owned-demo', code: 'manual-stop-completed' }],
  );
});

test('Node global and Python pip inventories admit only structured safe metadata', () => {
  assert.deepEqual(
    parseNpmGlobals(
      JSON.stringify({
        dependencies: {
          typescript: { version: '5.9.3' },
          '@scope/tool': { version: '1.2.0' },
          '../../token': { version: 'bad' },
        },
      }),
    ).map((p) => p.name),
    ['typescript', '@scope/tool'],
  );
  assert.deepEqual(
    parsePipInstalled(
      JSON.stringify([
        { name: 'requests', version: '2.32.0' },
        { name: '../../../secret', version: '1.0' },
      ]),
    ).map((p) => p.name),
    ['requests'],
  );
  assert.deepEqual(parsePipInstalled('invalid json'), []);
  assert.deepEqual(parseNpmGlobals('invalid json'), []);
});

test('Monitoring scope accepts only the exact read-only projection path', () => {
  assert.equal(parseObservabilityScope('/'), 'full');
  assert.equal(parseObservabilityScope('/?scope=monitoring'), 'monitoring');
  for (const path of [
    undefined,
    '/?scope=full',
    '/?scope=monitoring&extra=1',
    '/?scope=MONITORING',
    '/terminal',
    '/?scope=monitoring%26command=run',
  ]) {
    assert.equal(parseObservabilityScope(path), null);
  }
});

test('process metrics require verified tick rate and boot clock, not a hardcoded conversion', () => {
  assert.deepEqual(parseProcessClock('100 500.4', 500), { ticksPerSecond: 100 });
  for (const raw of ['100 450', '0 500', 'NaN 500', '100 500 extra', '1e2 500']) {
    assert.equal(parseProcessClock(raw, 500), null);
  }
  assert.equal(parseProcessClock('100 500', NaN), null);
  assert.equal(processCpuPercent(10, 10, 200, 100), 0);
  assert.equal(processCpuPercent(10, 40, 200, 100), 150);
  assert.equal(processCpuPercent(10, 9, 200, 100), null);
  assert.equal(processCpuPercent(10, 40, 0, 100), null);
});

test('sampled process metrics preserve PID identity, zero CPU and unavailable clocks', async () => {
  let phase = 0;
  let mono = 0;
  const options = {
    enumerate: () => ['41', '42', '43'],
    read: (file) => {
      const pid = Number(file.split('/')[2]);
      if (file.endsWith('/status')) return 'Name: node\nVmRSS: 2048 kB';
      if (pid === 43 && phase === 0) throw { code: 'ENOENT' };
      return stat(pid, 1, pid === 42 && phase === 1 ? '421' : '420');
    },
    selfPid: 41,
    monotonic: () => mono,
    uptime: () => 500 + mono / 1000,
    clock: async () => ({ ticksPerSecond: 100 }),
    pause: async () => {
      mono += 250;
      phase++;
    },
  };
  const result = await readSampledProcessInventory(options);
  assert.equal(result.state, 'ok');
  assert.equal(result.processes.find((p) => p.pid === 41).cpuPercent, 0);
  assert.equal(result.processes.find((p) => p.pid === 41).uptimeSeconds, 496);
  assert.equal(result.processes.find((p) => p.pid === 42).cpuPercent, null);
  assert.equal(result.processes.find((p) => p.pid === 43).cpuPercent, null);
  const missing = await readSampledProcessInventory({ ...options, clock: async () => null });
  assert.ok(missing.processes.every((p) => p.cpuPercent === null && p.uptimeSeconds === null));
});

test('monitoring reads process status only for the published sample and awaits async probes', async () => {
  const calls = [];
  let phase = 0;
  let mono = 0;
  const options = {
    enumerate: async () => ['41', '42'],
    read: async (file) => {
      calls.push([phase, file]);
      await Promise.resolve();
      const pid = Number(file.split('/')[2]);
      return file.endsWith('/status') ? 'Name: node\nVmRSS: 2048 kB' : stat(pid, 1);
    },
    selfPid: 41,
    monotonic: () => mono,
    uptime: () => 500 + mono / 1000,
    clock: async () => ({ ticksPerSecond: 100 }),
    pause: async () => {
      phase++;
      mono += 250;
    },
  };
  const result = await readSampledProcessInventory(options);
  assert.equal(result.state, 'ok');
  assert.equal(result.processes.length, 2);
  assert.deepEqual(calls, [
    [0, '/proc/41/stat'],
    [0, '/proc/42/stat'],
    [1, '/proc/41/stat'],
    [1, '/proc/41/status'],
    [1, '/proc/42/stat'],
    [1, '/proc/42/status'],
  ]);
  assert.ok(result.processes.every((p) => p.cpuPercent === 0 && p.rssMiB === 2));
  calls.length = 0;
  phase = 0;
  const fallback = await readSampledProcessInventory({ ...options, clock: async () => null });
  assert.equal(fallback.state, 'ok');
  assert.equal(calls.length, 4);
  assert.ok(fallback.processes.every((p) => p.cpuPercent === null && p.name === 'node'));
});
