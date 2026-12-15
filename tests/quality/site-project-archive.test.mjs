import assert from 'node:assert/strict';
import test from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { SiteFleetHost } from '../../src/modules/host/site-fleet-host.ts';

async function fixture(t) {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'pockethost-static-archive-'));
  const root = path.join(temp, 'sites');
  const listener = createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  return { fleet: new SiteFleetHost(root, port), root, temp };
}

const approve = (expectedRevision) => ({ approved: true, expectedRevision });
const html = (value) => [{ name: 'index.html', bytes: Buffer.from(value) }];

test('HLC Static archive roundtrip retains ID, release history and stopped intent', async (t) => {
  const { fleet, root } = await fixture(t);
  const site = await fleet.create('Fixture');
  await fleet.deploy(site.id, html('<h1>One</h1>'));
  const latest = await fleet.deploy(site.id, html('<h1>Two</h1>'));
  const revision = fleet.retirementRevision(site.id);
  const archived = await fleet.archive(site.id, approve(revision));
  assert.deepEqual(archived, { archived: site.id, revision });
  assert.deepEqual(fleet.list(), []);
  assert.equal(existsSync(path.join(root, site.id)), false);
  assert.equal(fleet.listArchived()[0].revision, revision);
  assert.equal(fleet.listArchived()[0].releases, 2);
  assert.equal(
    readFileSync(
      path.join(root, '.retired', site.id, 'releases', latest.activeRelease, 'index.html'),
      'utf8',
    ),
    '<h1>Two</h1>',
  );
  const restored = await fleet.restoreArchive(site.id, approve(revision));
  assert.equal(restored.id, site.id);
  assert.equal(restored.port, site.port);
  assert.equal(restored.state, 'stopped');
  assert.equal(restored.pid, null);
  assert.equal(restored.activeRelease, latest.activeRelease);
  assert.deepEqual(restored.history, latest.history);
  assert.deepEqual(fleet.listArchived(), []);
});

test('HLC Static archive refuses stale approval and linked files', async (t) => {
  const { fleet, root, temp } = await fixture(t);
  const site = await fleet.create('Fixture');
  const stale = fleet.retirementRevision(site.id);
  await fleet.deploy(site.id, html('<h1>New</h1>'));
  await assert.rejects(fleet.archive(site.id, approve(stale)), /changed/);
  const foreign = path.join(temp, 'foreign');
  writeFileSync(foreign, 'keep');
  const link = path.join(root, site.id, 'activity.log');
  symlinkSync(foreign, link);
  await assert.rejects(
    fleet.archive(site.id, approve(fleet.retirementRevision(site.id))),
    /linked/,
  );
  assert.equal(readFileSync(foreign, 'utf8'), 'keep');
  rmSync(link);
  assert.equal(fleet.list()[0].id, site.id);
});

test('HLC Static archive restore refuses allocated port without altering either project', async (t) => {
  const { fleet } = await fixture(t);
  const site = await fleet.create('Archived');
  const revision = fleet.retirementRevision(site.id);
  await fleet.archive(site.id, approve(revision));
  const other = await fleet.create('Other');
  assert.equal(other.port, site.port);
  await assert.rejects(fleet.restoreArchive(site.id, approve(revision)), /collision/);
  assert.equal(fleet.list()[0].id, other.id);
  assert.equal(fleet.listArchived()[0].id, site.id);
  await fleet.remove(other.id, { activeRelease: null, releases: 0 });
  assert.equal((await fleet.restoreArchive(site.id, approve(revision))).state, 'stopped');
});

test('Static named deletion binds the full tree and preserves independent backup', async (t) => {
  const { fleet, root, temp } = await fixture(t);
  const site = await fleet.create('Delete fixture');
  const latest = await fleet.deploy(site.id, html('<h1>One</h1>'));
  const file = path.join(root, site.id, 'releases', latest.activeRelease, 'index.html');
  const backup = path.join(temp, 'backup');
  writeFileSync(backup, 'keep');
  const review = fleet.deletionReview(site.id);
  assert.equal(review.kind, 'static');
  assert.equal(review.scopes[0].scope, 'project');
  assert.equal(review.state, 'reviewed-stopped');
  const approval = { approved: true, name: site.name, expectedRevision: review.revision };
  await assert.rejects(
    fleet.deleteProject(site.id, { ...approval, name: 'wrong' }),
    /current deletion revision/,
  );
  writeFileSync(file, '<h1>Two changed</h1>');
  await assert.rejects(fleet.deleteProject(site.id, approval), /current deletion revision/);
  assert.equal(readFileSync(file, 'utf8'), '<h1>Two changed</h1>');
  const current = fleet.deletionReview(site.id);
  assert.deepEqual(
    await fleet.deleteProject(site.id, { ...approval, expectedRevision: current.revision }),
    { deleted: site.id, revision: current.revision },
  );
  assert.equal(existsSync(path.join(root, site.id)), false);
  assert.equal(readFileSync(backup, 'utf8'), 'keep');
});

test('Static archived deletion uses its own review, not restore revision or old port', async (t) => {
  const { fleet, root } = await fixture(t);
  const site = await fleet.create('Archived fixture');
  const revision = fleet.retirementRevision(site.id);
  await fleet.archive(site.id, approve(revision));
  const other = await fleet.create('Other');
  assert.equal(other.port, site.port);
  const review = fleet.deletionReview(site.id, true);
  assert.equal(review.scopes[0].scope, 'archive');
  await assert.rejects(
    fleet.deleteArchived(site.id, { approved: true, name: site.name, expectedRevision: revision }),
    /current deletion revision/,
  );
  assert.deepEqual(
    await fleet.deleteArchived(site.id, {
      approved: true,
      name: site.name,
      expectedRevision: review.revision,
    }),
    { deleted: site.id, revision: review.revision },
  );
  assert.equal(existsSync(path.join(root, '.retired', site.id)), false);
  assert.equal(fleet.list()[0].id, other.id);
});
