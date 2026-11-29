import test from 'node:test';
import assert from 'node:assert/strict';
import { isRouteReady, routeTitles } from '../../scripts/test-lab/route-readiness.mjs';

function pageState(
  pathname,
  { loading = false, sidebar = true, root = true, title = routeTitles.projects } = {},
) {
  const doc = {
    querySelector(selector) {
      if (selector === '[role="progressbar"][aria-label="Loading page"]')
        return loading ? {} : null;
      if (selector === '[data-slot="sidebar-wrapper"]') return sidebar ? {} : null;
      if (selector === '#root')
        return root ? { textContent: 'PocketHost management content loaded' } : null;
      if (selector === 'h1') return title === null ? null : { textContent: title };
      return null;
    },
  };
  return { doc, win: { location: { pathname } } };
}

test('Test Lab only accepts the selected completed route, not stale SPA content', () => {
  const expected = { path: '/projects', title: routeTitles.projects };
  assert.equal(routeTitles.projects, 'Node.js applications');
  assert.equal(isRouteReady(expected, pageState('/projects', { title: 'Projects' })), false);
  assert.equal(isRouteReady(expected, pageState('/sites')), false);
  assert.equal(isRouteReady(expected, pageState('/projects', { loading: true })), false);
  assert.equal(isRouteReady(expected, pageState('/projects', { title: 'Sites' })), false);
  assert.equal(isRouteReady(expected, pageState('/projects', { sidebar: false })), false);
  assert.equal(isRouteReady(expected, pageState('/projects', { root: false })), false);
  assert.equal(isRouteReady(expected, pageState('/projects')), true);
});

test('Test Lab handles basename paths for routes without hardcoded headings', () => {
  assert.equal(
    isRouteReady(
      { path: '/settings/appearance' },
      pageState('/pockethost/settings/appearance', { title: null }),
    ),
    true,
  );
  assert.equal(
    isRouteReady({ path: '/settings/appearance' }, pageState('/settings/network', { title: null })),
    false,
  );
  assert.equal(
    isRouteReady({ path: '/projects' }, pageState('/myprojects', { title: null })),
    false,
  );
  assert.equal(isRouteReady(null, pageState('/projects')), false);
});

test('detail readiness requires exact path, fixed tab and visible workspace panel', () => {
  const expected = {
    path: '/sites/site-' + 'a'.repeat(32),
    search: '?tab=files',
    title: 'Website details',
    tab: 'Files',
  };
  const context = pageState(expected.path, { title: expected.title });
  const original = context.doc.querySelector;
  context.win.location.search = expected.search;
  const panel = { hidden: false, getClientRects: () => [{}] };
  const tab = { textContent: 'Files', getAttribute: () => 'panel' };
  const workspace = { querySelector: () => tab, contains: (value) => value === panel };
  assert.equal(isRouteReady(expected, context), false);
  context.doc.querySelector = (selector) =>
    selector === '[data-project-workspace]' ? workspace : original(selector);
  context.doc.getElementById = () => panel;
  assert.equal(isRouteReady(expected, context), true);
  tab.textContent = 'Overview';
  assert.equal(isRouteReady(expected, context), false);
  tab.textContent = 'Files';
  panel.hidden = true;
  assert.equal(isRouteReady(expected, context), false);
  panel.hidden = false;
  context.win.location.search = '?tab=logs';
  assert.equal(isRouteReady(expected, context), false);
});
