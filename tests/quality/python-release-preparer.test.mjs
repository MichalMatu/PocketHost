import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { preparePythonReleaseVenv } from '../../src/modules/host/python-release-preparer.ts';

function fixture(requirementsFile = 'requirements.txt') {
  const root = mkdtempSync(path.join(os.tmpdir(), 'python-release-'));
  mkdirSync(path.join(root, 'source'), { mode: 0o700 });
  writeFileSync(path.join(root, 'source', 'requirements.txt'), 'requests==2.34.2\n');
  const calls = [];
  const spec = {
    releaseRoot: root,
    runtime: {
      profile: 'debian12-arm64',
      source: { entrypoint: 'server.py', requirementsFile, frontendDirectory: null },
      guestPackages: [],
      entrypointArgs: [],
      initializationArgs: null,
    },
    container: 'pockethost-python-qa',
    verifyCandidate() {},
  };
  const execute = async (plan) => {
    calls.push(plan);
    if (plan.args.includes('venv')) {
      mkdirSync(path.join(root, 'venv/bin'));
      writeFileSync(path.join(root, 'venv/bin/python'), '', { mode: 0o700 });
    }
    return { code: 0, signal: null };
  };
  return { root, spec, calls, execute };
}

test('prepares release venv, reviewed wheel requirements and pip check before receipt', async () => {
  const { root, spec, calls, execute } = fixture();
  try {
    const proof = await preparePythonReleaseVenv(spec, execute);
    assert.equal(
      proof.requirementsSha256,
      createHash('sha256').update('requests==2.34.2\n').digest('hex'),
    );
    assert.equal(calls.length, 3);
    assert.deepEqual(calls[0].args.slice(-5), [
      '/usr/bin/python3',
      '-m',
      'venv',
      '--copies',
      '/mnt/pockethost-venv',
    ]);
    assert.ok(calls[1].args.includes('--only-binary=:all:'));
    assert.equal(
      calls[1].args[calls[1].args.indexOf('--index-url') + 1],
      'https://pypi.org/simple',
    );
    assert.ok(calls[1].args.includes('/mnt/pockethost-app/requirements.txt'));
    assert.equal(calls[2].args.at(-1), 'check');
    assert.deepEqual(
      JSON.parse(readFileSync(path.join(root, '.python-venv-prepared.json'))),
      proof,
    );
    await assert.rejects(preparePythonReleaseVenv(spec, execute), /reconciled/);
    assert.equal(calls.length, 3);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('explicitly omitted requirements still create and check a release venv', async () => {
  const { root, spec, calls, execute } = fixture(null);
  try {
    assert.equal((await preparePythonReleaseVenv(spec, execute)).requirementsSha256, null);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].args.at(-1), 'check');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('failed dependency command never publishes preparation evidence', async () => {
  const { root, spec, execute } = fixture();
  try {
    await assert.rejects(
      preparePythonReleaseVenv(spec, async (plan) =>
        plan.args.includes('install') ? { code: 1, signal: null } : execute(plan),
      ),
      /preparation failed/,
    );
    assert.equal(existsSync(path.join(root, '.python-venv-prepared.json')), false);
    await assert.rejects(preparePythonReleaseVenv(spec, execute), /reconciled/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('rejects unsupported profile, traversal and changed candidate before execution', async () => {
  const { root, spec, calls, execute } = fixture('../requirements.txt');
  try {
    await assert.rejects(preparePythonReleaseVenv(spec, execute), /requirements path/);
    await assert.rejects(
      preparePythonReleaseVenv(
        { ...spec, runtime: { ...spec.runtime, profile: 'termux-native' } },
        execute,
      ),
      /qualified guest/,
    );
    await assert.rejects(
      preparePythonReleaseVenv(
        {
          ...spec,
          verifyCandidate() {
            throw Error('candidate changed');
          },
        },
        execute,
      ),
      /candidate changed/,
    );
    assert.equal(calls.length, 0);
    assert.equal(existsSync(path.join(root, 'venv')), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('accepts ordinary requirements with comments, extras, ranges, and environment markers', async () => {
  const { root, spec, calls, execute } = fixture();
  try {
    const text =
      '# reviewed\nFlask>=3,<4\nrequests[socks]==2.34.2 ; python_version >= "3.11"\nWerkzeug~=3.1 # reviewed\n';
    writeFileSync(path.join(root, 'source', 'requirements.txt'), text);
    assert.equal(
      (await preparePythonReleaseVenv(spec, execute)).requirementsSha256,
      createHash('sha256').update(text).digest('hex'),
    );
    assert.equal(calls.length, 3);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('rejects unsafe pip inputs before creating a release venv or invoking subprocesses', async () => {
  const cases = [
    '--index-url https://example.invalid/simple\n',
    'requests==2.34.2 --extra-index-url https://example.invalid\n',
    'requests==2.34.2 --hash=sha256:0123\n',
    '-r additional.txt\n',
    '-c constraints.txt\n',
    '-e .\n',
    'requests @ https://example.invalid/requests.whl\n',
    'git+https://example.invalid/repo\n',
    './local.whl\n',
    'requests==${VERSION}\n',
    'requests==2.34.2\\\n--find-links https://example.invalid\n',
    'requests==2.34.2 ; python_version == "3.11" --trusted-host example.invalid\n',
    'requests==2.34.2\0\n',
    '# comment\r--index-url https://example.invalid\n',
    '# comment\u2028--index-url https://example.invalid\n',
    '# comment\\\nrequests==2.34.2\n',
    Buffer.from([0xff, 0xfe, 0xfd]),
  ];
  for (const input of cases) {
    const { root, spec, calls, execute } = fixture();
    try {
      writeFileSync(path.join(root, 'source', 'requirements.txt'), input);
      await assert.rejects(
        preparePythonReleaseVenv(spec, execute),
        /Unsupported reviewed Python requirements/,
      );
      assert.equal(calls.length, 0);
      assert.equal(existsSync(path.join(root, 'venv')), false);
      assert.equal(existsSync(path.join(root, '.python-venv-prepared.json')), false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});

test('refuses changed reviewed requirements before pip install', async () => {
  const { root, spec, calls, execute } = fixture();
  try {
    await assert.rejects(
      preparePythonReleaseVenv(spec, async (plan) => {
        const result = await execute(plan);
        if (calls.length === 1)
          writeFileSync(path.join(root, 'source', 'requirements.txt'), 'Flask==3.1.0\n');
        return result;
      }),
      /changed before installation/,
    );
    assert.equal(calls.length, 1);
    assert.equal(existsSync(path.join(root, '.python-venv-prepared.json')), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
