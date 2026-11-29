import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canNavigateDetailTab,
  detailRoutes,
  resolveDetailRoute,
} from '../../scripts/test-lab/detail-routes.mjs';
import { screenshotName, isAllowedScreenshotName } from '../../scripts/test-lab/artifact-names.mjs';

const site = { id: 'site-' + 'a'.repeat(32) };
const node = { id: 'node-' + 'b'.repeat(32) };

test('fixed detail aliases resolve only one owned valid project and a fixed tab', () => {
  for (const [alias, [kind, query, tab]] of Object.entries(detailRoutes)) {
    const entry = kind === 'sites' ? site : node;
    const catalog = { [kind]: [entry] };
    assert.deepEqual(resolveDetailRoute(alias, catalog), {
      path: '/' + kind + '/' + entry.id,
      search: '?tab=' + query,
      title: kind === 'sites' ? 'Website details' : 'Application details',
      tab,
    });
    assert.equal(isAllowedScreenshotName(screenshotName(alias, 'mobile')), true);
    for (const entries of [
      [],
      [entry, entry],
      [{ id: entry.id + '/other' }],
      [{ id: 'foreign' }],
    ]) {
      assert.equal(resolveDetailRoute(alias, { [kind]: entries }), null);
    }
    assert.equal(resolveDetailRoute(alias, null), null);
  }
  assert.equal(resolveDetailRoute('sitefiles?tab=settings', { sites: [site] }), null);
  assert.equal(resolveDetailRoute('nodeoverview', { projects: [site] }), null);
  assert.equal(resolveDetailRoute('siteoverview', { sites: [node] }), null);
  assert.equal(isAllowedScreenshotName('siteoverview?secret-mobile.png'), false);
});

test('SPA detail transitions are restricted to distinct fixed tabs of one verified project', () => {
  const catalog = { sites: [site], projects: [node] };
  const overview = resolveDetailRoute('siteoverview', catalog);
  const files = resolveDetailRoute('sitefiles', catalog);
  assert.equal(canNavigateDetailTab(overview, files), true);
  assert.equal(canNavigateDetailTab(files, overview), true);
  assert.equal(canNavigateDetailTab(overview, overview), false);
  assert.equal(canNavigateDetailTab(null, files), false);
  assert.equal(canNavigateDetailTab(overview, resolveDetailRoute('nodeoverview', catalog)), false);
  assert.equal(canNavigateDetailTab(overview, { ...files, search: '?tab=settings' }), false);
  assert.equal(canNavigateDetailTab(overview, { ...files, tab: 'Publish' }), false);
  assert.equal(
    canNavigateDetailTab(overview, { ...files, path: '/sites/site-' + 'b'.repeat(32) }),
    false,
  );
});
