import test from 'node:test';
import assert from 'node:assert/strict';
import { detailRoutes } from '../../scripts/test-lab/detail-routes.mjs';
import {
  finishRefreshGeometry,
  installRefreshGeometry,
  qualifiesRefresh,
} from '../../scripts/test-lab/refresh-geometry.mjs';
import {
  buildReviewKind,
  refreshOptions,
  replayedBothBuildReviews,
  trafficFixture,
  waitForBuildReviews,
} from '../../scripts/test-lab/refresh-regression.mjs';

test('refresh geometry detects transient displacement and removed elements', () => {
  let top = 100;
  let connected = true;
  let next;
  let observed;
  const node = {
    get isConnected() {
      return connected;
    },
    getBoundingClientRect: () => ({ top, left: 20, width: 300, height: 80 }),
  };
  class Observer {
    static supportedEntryTypes = ['layout-shift'];
    constructor(callback) {
      observed = callback;
    }
    observe() {
      return undefined;
    }
    takeRecords() {
      return [];
    }
    disconnect() {
      return undefined;
    }
  }
  const context = {
    win: {
      scrollX: 0,
      scrollY: 0,
      getComputedStyle: () => ({ visibility: 'visible' }),
      PerformanceObserver: Observer,
      requestAnimationFrame(fn) {
        next = fn;
        return 1;
      },
      cancelAnimationFrame() {
        return undefined;
      },
    },
    doc: { querySelectorAll: () => [node] },
  };
  installRefreshGeometry(context);
  top = 180;
  next();
  connected = false;
  next();
  observed({ getEntries: () => [{ value: 0.1, hadRecentInput: true }] });
  top = 100;
  connected = true;
  next();
  const report = finishRefreshGeometry(context);
  assert.equal(report.maxDeltaPx, 80);
  assert.equal(report.maxMissing, 1);
  assert.equal(report.shiftScore, 0.1);
  assert.equal(qualifiesRefresh(report, 3, 0, 0), false);
  installRefreshGeometry(context);
  next();
  next();
  const stable = finishRefreshGeometry(context);
  assert.equal(qualifiesRefresh(stable, 3, 0, 0), true);
  assert.equal(qualifiesRefresh(stable, 0, 0, 0), false);
  assert.equal(qualifiesRefresh(stable, 3, 1, 0), false);
  assert.equal(qualifiesRefresh(stable, 3, 0, 1), false);
});

test('browser regression accepts only pinned, explicitly allowlisted private HTTP cases', () => {
  const sha = 'a'.repeat(40);
  const baseArg = '--base=http://192.168.0.16:18878';
  const args = [baseArg, '--sha=' + sha, '--cases=shizuku-error,network'];
  assert.deepEqual(refreshOptions(args), {
    origin: 'http://192.168.0.16:18878',
    sha,
    selected: ['shizuku-error', 'network'],
  });
  for (const base of ['https://192.168.0.16', 'http://example.com', 'http://10.0.0.1/path'])
    assert.throws(() => refreshOptions(['--base=' + base, ...args.slice(1)]));
  assert.deepEqual(refreshOptions([...args.slice(0, 2), '--cases=packages']).selected, [
    'packages',
  ]);
  const overviewArgs = [...args.slice(0, 2), '--cases=nodeoverview'];
  assert.deepEqual(refreshOptions(overviewArgs).selected, ['nodeoverview']);
  assert.deepEqual(refreshOptions([...args.slice(0, 2), '--cases=nodebuild']).selected, [
    'nodebuild',
  ]);
  const nodeTabs = Object.keys(detailRoutes).filter((alias) => alias.startsWith('node'));
  assert.equal(nodeTabs.length, 9);
  assert.deepEqual(
    refreshOptions([...args.slice(0, 2), '--cases=' + nodeTabs.join(',')]).selected,
    nodeTabs,
  );
  assert.throws(() => refreshOptions([...args.slice(0, 2), '--cases=terminal']));
  assert.throws(() => refreshOptions([...args.slice(0, 2), '--cases=deployments']));
  assert.throws(() => refreshOptions([...args.slice(0, 2), '--cases=hosting']));
  assert.deepEqual(refreshOptions([...args.slice(0, 2), '--cases=sites,projects']).selected, [
    'sites',
    'projects',
  ]);
  assert.throws(() => refreshOptions([...args.slice(0, 2), '--cases=network,network']));
  assert.throws(() => refreshOptions([args[0], '--sha=main', args[2]]));
});

test('traffic fixture is scoped to an exact owned-project-shaped route and range', () => {
  const id = 'node-' + 'b'.repeat(32);
  const endpoint = 'http://localhost/api/v1/node-projects/';
  const fixture = trafficFixture(new URL(endpoint + id + '/traffic?range=24h'));
  assert.equal(fixture.projectId, id);
  assert.equal(fixture.summary.requests, 3);
  assert.equal(fixture.current, false);
  assert.equal(trafficFixture(new URL(endpoint + 'foreign/traffic?range=24h')), null);
  assert.equal(trafficFixture(new URL(endpoint + id + '/traffic?range=30d')), null);
  const wrongKind = new URL('http://localhost/api/v1/sites/' + id + '/traffic?range=24h');
  assert.equal(trafficFixture(wrongKind), null);
});

test('Build refresh requires both exact-project review replays', () => {
  const id = 'node-' + 'b'.repeat(32);
  const path = '/projects/' + id;
  const base = 'http://localhost/api/v1/node-projects/';
  assert.equal(buildReviewKind(new URL(base + id + '/dependency-review'), path), 'dependency');
  assert.equal(buildReviewKind(new URL(base + id + '/build-review'), path), 'build');
  assert.equal(buildReviewKind(new URL(base + id + '/build-review?extra=1'), path), null);
  assert.equal(buildReviewKind(new URL(base + id + '/install-dependencies'), path), null);
  assert.equal(
    buildReviewKind(new URL(base + id + '/build-review'), '/projects/node-invalid'),
    null,
  );
  assert.equal(
    buildReviewKind(new URL(base + id + '/build-review'), '/projects/node-' + 'c'.repeat(32)),
    null,
  );
  const before = { dependency: 2, build: 2 };
  assert.equal(replayedBothBuildReviews(before, { dependency: 3, build: 2 }), false);
  assert.equal(replayedBothBuildReviews(before, { dependency: 2, build: 3 }), false);
  assert.equal(replayedBothBuildReviews(before, { dependency: 3, build: 3 }), true);
});

test('Build readiness requires both current reviews, on legacy and corrected UI', async () => {
  for (const mode of ['legacy', 'corrected']) {
    const checked = [];
    let secondReady = false;
    const page = {
      getByText(text, options) {
        assert.equal(options.exact, true);
        const kind = text === 'Current candidate: dependencies checked.' ? 'Dependency' : 'Build';
        assert.equal(
          text,
          kind === 'Dependency'
            ? 'Current candidate: dependencies checked.'
            : 'Current candidate: build checked.',
        );
        return {
          or(selector) {
            assert.equal(
              selector,
              '[aria-label="' + kind + ' verification"][data-review-state="checked"]',
            );
            return {
              async waitFor() {
                if (kind === 'Build' && !secondReady) throw new Error('Review pending');
                checked.push(mode === 'legacy' ? text : selector);
              },
            };
          },
        };
      },
      locator(selector) {
        return selector;
      },
    };
    await assert.rejects(waitForBuildReviews(page), /Review pending/);
    assert.equal(checked.length, 1);
    checked.length = 0;
    secondReady = true;
    await waitForBuildReviews(page);
    assert.equal(checked.length, 2);
  }
});
