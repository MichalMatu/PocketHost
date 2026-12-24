import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { SiteFleetHost } from '../../src/modules/host/site-fleet-host.ts';
import { stageStaticRelease } from '../../src/modules/host/site-fleet-storage.ts';
import { withStagedSourceArtifact } from '../../src/modules/host/hosting-source-artifact.ts';

function fixture() {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'pockethost-h2-fleet-test-'));
  return { tmp, root: path.join(tmp, 'managed') };
}
async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
const file = (name, value) => ({ name, bytes: Buffer.from(value) });

test('H2: two real isolated sites, live asset release, HTTP health and one-step rollback', async () => {
  const { tmp, root } = fixture();
  const port = await freePort();
  const fleet = new SiteFleetHost(root, port);
  let firstId;
  let secondId;
  try {
    const first = await fleet.create('My Website');
    const second = await fleet.create('Second site');
    firstId = first.id;
    secondId = second.id;
    assert.notEqual(first.id, second.id);
    assert.notEqual(first.port, second.port);
    assert.equal(fleet.list().length, 2);
    assert.equal(first.state, 'stopped');
    assert.equal(first.activeRelease, null);
    assert.equal(first.pid, null);
    assert.equal(await fleet.health(firstId), false);
    await assert.rejects(fleet.start(firstId), /Publish/);

    const published = await fleet.deploy(firstId, [
      file(
        'index.html',
        '<html><link rel="stylesheet" href="./css/site.css"><h1>Uploaded H2 v1</h1></html>',
      ),
      file('css/site.css', 'body{color:red}'),
    ]);
    assert.equal(published.state, 'stopped');
    assert.equal(published.fileCount, 2);
    assert.equal(published.history[0].action, 'publish');
    assert.equal(published.canRollback, false);
    assert.equal((await fleet.start(firstId)).state, 'running');
    assert.equal(await fleet.health(firstId), true);
    const markerFile = path.join(root, firstId, '.pockethost-site.json');
    const recovery = () => JSON.parse(readFileSync(markerFile, 'utf8')).recovery;
    assert.equal(recovery().desired, 'running');
    assert.equal(recovery().restoreOnBoot, false);
    assert.equal(recovery().restartOnCrash, false);
    const original = fleet.inspect(firstId);
    assert.ok(original.pid >= 2);
    assert.match(original.startTicks, /^\d+$/);
    assert.ok(original.uptimeSeconds >= 0);
    let response = await fetch('http://127.0.0.1:' + first.port + '/');
    assert.equal(response.status, 200);
    assert.match(await response.text(), /Uploaded H2 v1/);
    assert.match(response.headers.get('x-pockethost-instance'), /^[0-9a-f-]{36}$/);
    response = await fetch('http://127.0.0.1:' + first.port + '/css/site.css');
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'body{color:red}');
    assert.equal(
      (await fetch('http://127.0.0.1:' + first.port + '/.pockethost-site.json')).status,
      404,
    );
    assert.equal((await fetch('http://127.0.0.1:' + first.port + '/missing.js')).status, 404);
    assert.equal(
      (await fetch('http://127.0.0.1:' + first.port + '/', { method: 'POST' })).status,
      405,
    );

    const updated = await fleet.deploy(firstId, [file('index.html', '<h1>Uploaded H2 v2</h1>')]);
    assert.equal(updated.state, 'running');
    assert.notEqual(updated.activeRelease, original.activeRelease);
    assert.equal(updated.previousRelease, original.activeRelease);
    assert.equal(updated.canRollback, true);
    assert.equal(updated.fileCount, 1);
    response = await fetch('http://127.0.0.1:' + first.port + '/');
    assert.match(await response.text(), /Uploaded H2 v2/);
    const undone = await fleet.rollback(firstId);
    assert.equal(undone.activeRelease, original.activeRelease);
    assert.equal(undone.previousRelease, null);
    response = await fetch('http://127.0.0.1:' + first.port + '/');
    assert.match(await response.text(), /Uploaded H2 v1/);
    await assert.rejects(fleet.rollback(firstId), /previous/);

    const restarted = await fleet.restart(firstId);
    assert.equal(restarted.state, 'running');
    assert.ok(restarted.pid !== original.pid || restarted.startTicks !== original.startTicks);
    assert.equal(await fleet.health(firstId), true);
    assert.ok(fleet.logs(firstId).some((line) => /PocketHost owned H2 site listening/.test(line)));
    assert.equal((await fleet.stop(firstId)).state, 'stopped');
    assert.equal(recovery().desired, 'stopped');
    assert.equal(recovery().pending, false);
    assert.equal(await fleet.health(firstId), false);

    await fleet.deploy(secondId, [file('index.html', '<h1>Second project</h1>')]);
    assert.equal((await fleet.start(secondId)).state, 'running');
    const response2 = await fetch('http://127.0.0.1:' + second.port + '/');
    assert.match(await response2.text(), /Second project/);
    assert.equal((await fleet.stop(secondId)).state, 'stopped');
    assert.equal(fleet.list().length, 2);
  } finally {
    for (const id of [firstId, secondId].filter(Boolean)) {
      try {
        if (fleet.inspect(id).state === 'running') await fleet.stop(id);
      } catch {
        /* fail closed */
      }
    }
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('H2: invalid name, unknown ID and unowned directory fail closed', async () => {
  const { tmp, root } = fixture();
  try {
    const fleet = new SiteFleetHost(root, await freePort());
    await assert.rejects(fleet.create('../outside'), /name/);
    await assert.rejects(fleet.create('A'), /name/);
    assert.throws(() => fleet.inspect('foreign-project'), /Unknown site/);
    mkdirSync(root);
    mkdirSync(path.join(root, 'site-' + 'a'.repeat(32)));
    assert.throws(() => fleet.list(), /ENOENT|marker|directory/i);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('H2: impossible source paths and malicious symlinks cannot become releases', async () => {
  const { tmp, root } = fixture();
  try {
    const fleet = new SiteFleetHost(root, await freePort());
    const item = await fleet.create('Owned static');
    await assert.rejects(
      fleet.deploy(item.id, [file('index.html', '<h1>safe</h1>'), file('../outside.js', 'bad')]),
      /Unsafe|denied/,
    );
    await assert.rejects(
      fleet.deploy(item.id, [file('index.html', '<h1>safe</h1>'), file('index.html', 'collision')]),
      /duplicate/i,
    );
    assert.equal(fleet.inspect(item.id).activeRelease, null);
    const external = path.join(tmp, 'foreign.html');
    writeFileSync(external, '<h1>external</h1>');
    symlinkSync(external, path.join(root, item.id, 'releases', 'evil-release'));
    await fleet.deploy(item.id, [file('index.html', '<h1>safe</h1>')]);
    assert.equal(fleet.inspect(item.id).activeRelease !== null, true);
    assert.equal(readFileSync(external, 'utf8'), '<h1>external</h1>');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('H2: occupied port is never adopted or terminated', async () => {
  const { tmp, root } = fixture();
  const fleet = new SiteFleetHost(root, await freePort());
  const foreign = createServer((_req, res) => res.end('foreign'));
  try {
    const owned = await fleet.create('Port conflict site');
    await fleet.deploy(owned.id, [file('index.html', '<h1>Owned</h1>')]);
    await new Promise((resolve, reject) => {
      foreign.once('error', reject);
      foreign.listen(owned.port, '127.0.0.1', resolve);
    });
    await assert.rejects(fleet.start(owned.id), /occupied/);
    assert.equal(fleet.inspect(owned.id).state, 'stopped');
    assert.equal(foreign.listening, true);
  } finally {
    if (foreign.listening) await new Promise((resolve) => foreign.close(resolve));
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('H2: forged own marker PID cannot signal another process', async () => {
  const { tmp, root } = fixture();
  try {
    const fleet = new SiteFleetHost(root, await freePort());
    const owned = await fleet.create('Process safety');
    const stat = readFileSync('/proc/' + process.pid + '/stat', 'utf8');
    const ticks = stat
      .slice(stat.lastIndexOf(')') + 2)
      .trim()
      .split(/\s+/)[19];
    const filename = path.join(root, owned.id, '.pockethost-site.json');
    const marker = JSON.parse(readFileSync(filename, 'utf8'));
    marker.process = { pid: process.pid, ticks, startedAt: new Date().toISOString() };
    writeFileSync(filename, JSON.stringify(marker));
    assert.equal(fleet.inspect(owned.id).state, 'unknown');
    assert.equal(fleet.inspect(owned.id).pid, null);
    await assert.rejects(fleet.stop(owned.id), /signal denied/);
    assert.equal(JSON.parse(readFileSync(filename, 'utf8')).recovery.desired, 'stopped');
    await assert.rejects(fleet.start(owned.id), /Publish|Unverified/);
    assert.equal(process.kill(process.pid, 0), true);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('H2: symlink root refuses all site creation without touching unrelated files', async () => {
  const { tmp, root } = fixture();
  const external = path.join(tmp, 'foreign');
  mkdirSync(external);
  symlinkSync(external, root);
  try {
    const fleet = new SiteFleetHost(root, await freePort());
    await assert.rejects(fleet.create('Do not adopt'), /linked/);
    assert.throws(() => fleet.list(), /linked/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('H2: invalid deploy and failed staging preserve active and rollback releases and capacity', async () => {
  const { tmp, root } = fixture();
  try {
    const fleet = new SiteFleetHost(root, await freePort());
    const item = await fleet.create('Staging failure fixture');
    const first = await fleet.deploy(item.id, [file('index.html', 'first')]);
    const second = await fleet.deploy(item.id, [file('index.html', 'second')]);
    const releases = path.join(root, item.id, 'releases');
    const before = readdirSync(releases).sort();
    for (const names of [
      ['assets.css', 'assets.css/nested.js'],
      ['assets.css/nested.js', 'assets.css'],
    ]) {
      await assert.rejects(
        fleet.deploy(item.id, [file('index.html', 'bad'), ...names.map((name) => file(name, 'x'))]),
        /file\/directory path conflict/,
      );
    }
    // Exercise the private staging writer's ordinary write-error cleanup,
    // independently of the earlier bundle/path validation.
    assert.throws(
      () => stageStaticRelease(releases, [file('index.html', 'bad'), file('index.html', 'again')]),
      /EEXIST/,
    );
    assert.deepEqual(readdirSync(releases).sort(), before);
    assert.equal(fleet.inspect(item.id).activeRelease, second.activeRelease);
    assert.equal(fleet.inspect(item.id).previousRelease, first.activeRelease);
    assert.equal(
      readFileSync(path.join(releases, second.activeRelease, 'index.html'), 'utf8'),
      'second',
    );
    assert.equal((await fleet.rollback(item.id)).activeRelease, first.activeRelease);
    const next = await fleet.deploy(item.id, [file('index.html', 'third')]);
    assert.equal(next.releases, 3);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('Static recovery requires opt-in and verified absence; preserves attempt budget', async () => {
  const { tmp, root } = fixture();
  const fleet = new SiteFleetHost(root, await freePort());
  let id;
  try {
    const item = await fleet.create('Recovery fixture');
    id = item.id;
    await fleet.deploy(id, [file('index.html', '<h1>Recovery</h1>')]);
    assert.equal(await fleet.recover(id), false);
    await fleet.start(id);
    const filename = path.join(root, id, '.pockethost-site.json');
    const running = JSON.parse(readFileSync(filename, 'utf8'));
    assert.equal(await fleet.recover(id), false);
    await fleet.stop(id);
    const stopped = JSON.parse(readFileSync(filename, 'utf8'));
    stopped.recovery = {
      ...running.recovery,
      restoreOnBoot: true,
      bootId: '00000000-0000-0000-0000-000000000000',
    };
    writeFileSync(filename, JSON.stringify(stopped));
    assert.equal(await fleet.recover(id), false);
    stopped.process = running.process;
    writeFileSync(filename, JSON.stringify(stopped));
    assert.equal(await fleet.recover(id), true);
    const recovered = JSON.parse(readFileSync(filename, 'utf8'));
    assert.equal(recovered.recovery.attempts, 1);
    assert.equal(recovered.recovery.pending, false);
    assert.equal(recovered.recovery.desired, 'running');
    assert.equal(recovered.activeRelease, running.activeRelease);
    assert.equal(await fleet.recover(id), false);
    await fleet.stop(id);
    assert.equal(await fleet.recover(id), false);
  } finally {
    if (id && fleet.inspect(id).state === 'running') await fleet.stop(id);
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('Static artifact uses the existing release transaction and preserves old release on tampering or stale review', async () => {
  const { tmp, root } = fixture();
  const scratch = path.join(tmp, 'scratch');
  mkdirSync(scratch, { mode: 0o700 });
  const fleet = new SiteFleetHost(root, await freePort());
  try {
    const site = await fleet.create('Artifact publication fixture');
    const first = await fleet.deploy(site.id, [file('index.html', 'first')]);
    const releases = path.join(root, site.id, 'releases');
    const payload = [
      Buffer.from('artifact homepage'),
      Buffer.from('asset contents'),
      Buffer.alloc(0),
    ];
    const entries = payload.map((bytes, index) => ({
      relative: 'asset-' + index,
      bytes: bytes.length,
    }));
    const assets = ['index.html', 'assets/Zażółć (1).txt', 'assets/empty.txt'].map(
      (name, index) => ({ name, relative: entries[index].relative }),
    );
    const stage = (fn) =>
      withStagedSourceArtifact(
        scratch,
        entries,
        {
          maxFiles: 100,
          maxFileBytes: 2 * 1024 * 1024,
          maxTotalBytes: 8 * 1024 * 1024,
          maxPathBytes: 32,
          maxDepth: 1,
        },
        (entry) => [payload[entries.findIndex((value) => value.relative === entry.relative)]],
        fn,
      );
    await stage(async (artifact) => {
      const prior = readdirSync(releases).sort();
      await assert.rejects(
        fleet.deploy(site.id, { artifact, assets }, { activeRelease: null, state: 'stopped' }),
        /changed since/,
      );
      assert.deepEqual(readdirSync(releases).sort(), prior);
      await assert.rejects(
        fleet.deploy(
          site.id,
          { artifact, assets: [assets[0], assets[0], assets[2]] },
          { activeRelease: first.activeRelease, state: 'stopped' },
        ),
        /inventory mismatch/,
      );
      assert.deepEqual(readdirSync(releases).sort(), prior);
      writeFileSync(
        path.join(artifact.directory, entries[1].relative),
        Buffer.alloc(payload[1].length, 'x'),
      );
      await assert.rejects(
        fleet.deploy(
          site.id,
          { artifact, assets },
          { activeRelease: first.activeRelease, state: 'stopped' },
        ),
        /Attested source/,
      );
      assert.deepEqual(readdirSync(releases).sort(), prior);
      assert.equal(fleet.inspect(site.id).activeRelease, first.activeRelease);
      assert.equal(
        readFileSync(path.join(releases, first.activeRelease, 'index.html'), 'utf8'),
        'first',
      );
    });
    const second = await stage((artifact) =>
      fleet.deploy(
        site.id,
        { artifact, assets },
        { activeRelease: first.activeRelease, state: 'stopped' },
      ),
    );
    assert.equal(second.state, 'stopped');
    assert.equal(second.previousRelease, first.activeRelease);
    assert.equal(second.fileCount, 3);
    for (const [index, item] of assets.entries())
      assert.deepEqual(
        readFileSync(path.join(releases, second.activeRelease, item.name)),
        payload[index],
      );
    assert.deepEqual(readdirSync(scratch), []);
    assert.equal((await fleet.rollback(site.id)).activeRelease, first.activeRelease);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('Static public release refuses obvious private material without losing legitimate config or previous release', async () => {
  const { tmp, root } = fixture();
  const scratch = path.join(tmp, 'scratch');
  mkdirSync(scratch, { mode: 0o700 });
  const fleet = new SiteFleetHost(root, await freePort());
  try {
    const site = await fleet.create('Public payload fence');
    const config = 'title: Home\npassword: ${PASSWORD}\ntoken: YOUR_TOKEN\n';
    const first = await fleet.deploy(site.id, [
      file('index.html', '<h1>Home</h1>'),
      file('assets/config.yml', config),
      file('assets/config.yml.dist', config),
      file('feed.xml', '<feed><title>Home</title></feed>'),
    ]);
    const releases = path.join(root, site.id, 'releases');
    const before = readdirSync(releases).sort();
    const token = 'ghp_' + 'X'.repeat(36);
    const privateKey = '-----BEGIN ' + 'PRIVATE KEY-----\n' + 'A'.repeat(64);
    for (const [name, content] of [
      ['assets/config.yml', 'token: ' + token],
      ['key.txt', privateKey],
      ['assets/config.json', JSON.stringify({ token })],
    ]) {
      await assert.rejects(
        fleet.deploy(site.id, [file('index.html', 'bad'), file(name, content)]),
        /private-key or token-like material/,
      );
      assert.deepEqual(readdirSync(releases).sort(), before);
      assert.equal(fleet.inspect(site.id).activeRelease, first.activeRelease);
    }
    const bytes = [Buffer.from('bad artifact home'), Buffer.from(' '.repeat(65534) + token)];
    const entries = bytes.map((payload, i) => ({ relative: 'asset-' + i, bytes: payload.length }));
    const assets = ['index.html', 'assets/config.yml'].map((name, i) => ({
      name,
      relative: entries[i].relative,
    }));
    await withStagedSourceArtifact(
      scratch,
      entries,
      {
        maxFiles: 100,
        maxFileBytes: 2 * 1024 * 1024,
        maxTotalBytes: 8 * 1024 * 1024,
        maxPathBytes: 32,
        maxDepth: 1,
      },
      (entry) => [bytes[entries.findIndex((value) => value.relative === entry.relative)]],
      async (artifact) => {
        await assert.rejects(
          fleet.deploy(
            site.id,
            { artifact, assets },
            { activeRelease: first.activeRelease, state: 'stopped' },
          ),
          /private-key or token-like material/,
        );
      },
    );
    assert.deepEqual(readdirSync(scratch), []);
    assert.deepEqual(readdirSync(releases).sort(), before);
    assert.equal(fleet.inspect(site.id).activeRelease, first.activeRelease);
    assert.equal(
      readFileSync(path.join(releases, first.activeRelease, 'assets/config.yml'), 'utf8'),
      config,
    );
    const second = await fleet.deploy(site.id, [
      file('index.html', 'updated'),
      file('assets/config.yml', config),
    ]);
    assert.equal(second.previousRelease, first.activeRelease);
    assert.equal((await fleet.rollback(site.id)).activeRelease, first.activeRelease);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
