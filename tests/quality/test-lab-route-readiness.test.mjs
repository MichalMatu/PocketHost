import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fixedRouteExpectation,
  isRouteReady,
  routeTitles,
} from '../../scripts/test-lab/route-readiness.mjs';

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
      { path: '/security/network' },
      pageState('/pockethost/security/network', { title: null }),
    ),
    true,
  );
  assert.equal(
    isRouteReady({ path: '/security/network' }, pageState('/settings/network', { title: null })),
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

test('Phone settings requires the canonical Android tab, not its legacy redirect or stale panel', () => {
  const expected = fixedRouteExpectation('phone', '/phone-settings');
  assert.deepEqual(expected, {
    path: '/shizuku',
    search: '?tab=phone-settings',
    title: 'Android & Shizuku',
    androidSection: 'phone-settings',
  });
  assert.deepEqual(fixedRouteExpectation('projects', '/projects'), {
    path: '/projects',
    title: routeTitles.projects,
  });
  const context = pageState('/shizuku', { title: expected.title });
  context.win.location.search = expected.search;
  const attributes = {
    'aria-selected': 'true',
    'aria-controls': 'android-module-panel',
  };
  const tab = { getAttribute: (name) => attributes[name] };
  const panel = {
    hidden: false,
    getAttribute: () => 'android-tab-phone-settings',
    getClientRects: () => [{}],
  };
  context.doc.getElementById = (id) =>
    id === 'android-tab-phone-settings' ? tab : id === 'android-module-panel' ? panel : null;
  assert.equal(isRouteReady(expected, context), true);
  context.win.location.pathname = '/phone-settings';
  assert.equal(isRouteReady(expected, context), false);
  context.win.location.pathname = '/shizuku';
  context.win.location.search = '?tab=diagnostics';
  assert.equal(isRouteReady(expected, context), false);
  context.win.location.search = expected.search;
  attributes['aria-selected'] = 'false';
  assert.equal(isRouteReady(expected, context), false);
  attributes['aria-selected'] = 'true';
  panel.hidden = true;
  assert.equal(isRouteReady(expected, context), false);
});

test('legacy Agents alias requires the canonical Local Agent API panel', () => {
  const expected = fixedRouteExpectation('agents', '/agents');
  assert.deepEqual(expected, {
    path: '/local-agent',
    search: '?tab=api',
    title: 'Local Agent',
    agentSection: 'api',
  });
  const context = pageState('/local-agent', { title: expected.title });
  context.win.location.search = expected.search;
  const tab = {
    getAttribute: (name) =>
      ({ 'aria-selected': 'true', 'aria-controls': 'agent-section-panel' })[name],
  };
  const panel = {
    hidden: false,
    getAttribute: () => 'agent-tab-api',
    getClientRects: () => [{}],
  };
  context.doc.getElementById = (id) =>
    id === 'agent-tab-api' ? tab : id === 'agent-section-panel' ? panel : null;
  assert.equal(isRouteReady(expected, context), true);
  context.win.location.search = '?tab=overview';
  assert.equal(isRouteReady(expected, context), false);
  context.win.location.search = expected.search;
  panel.hidden = true;
  assert.equal(isRouteReady(expected, context), false);
});

test('Python aliases require exact fixed runtime query and the correct heading', () => {
  for (const [alias, pathname, title] of [
    ['pythonprojects', '/projects', 'Python applications'],
    ['addpython', '/projects/new', 'Add Python application'],
  ]) {
    const expected = fixedRouteExpectation(alias, pathname + '?runtime=python');
    assert.deepEqual(expected, { path: pathname, search: '?runtime=python', title });
    const context = pageState(pathname, { title });
    assert.equal(isRouteReady(expected, context), false);
    context.win.location.search = '?runtime=python';
    assert.equal(isRouteReady(expected, context), true);
    context.win.location.search = '?runtime=python&project=unknown';
    assert.equal(isRouteReady(expected, context), false);
    context.win.location.search = '?runtime=node';
    assert.equal(isRouteReady(expected, context), false);
  }
});

test('Termux diagnostics and process audit verify their own canonical headings', () => {
  for (const [alias, path, title, other] of [
    ['runit', '/termux/diagnostics', 'Runit services', 'Termux process diagnostics'],
    ['monitoring', '/termux/diagnostics/processes', 'Termux process diagnostics', 'Runit services'],
  ]) {
    const expected = fixedRouteExpectation(alias, path);
    assert.deepEqual(expected, { path, title });
    assert.equal(isRouteReady(expected, pageState(path, { title })), true);
    assert.equal(isRouteReady(expected, pageState(path, { title: other })), false);
  }
});

test('GitHub import evidence requires its exact query and distinct wizard title', () => {
  const expected = fixedRouteExpectation('addgithub', '/hosting/new?source=github');
  const current = pageState('/hosting/new', { title: 'Import from GitHub' });
  assert.equal(isRouteReady(expected, current), false);
  current.win.location.search = '?source=github';
  assert.equal(isRouteReady(expected, current), true);
  const stale = pageState('/hosting/new', { title: 'Add project' });
  stale.win.location.search = '?source=github';
  assert.equal(isRouteReady(expected, stale), false);
});

test('GitHub fixed route needs the canonical page heading, not stale Platform content', () => {
  const expected = fixedRouteExpectation('github', '/github');
  assert.deepEqual(expected, { path: '/github', search: '', title: 'GitHub' });
  const context = pageState('/github', { title: 'GitHub' });
  context.win.location.search = '';
  assert.equal(isRouteReady(expected, context), true);
  context.win.location.search = '?unknown=1';
  assert.equal(isRouteReady(expected, context), false);
  context.win.location.search = '';
  context.doc.querySelector = (selector) =>
    selector === 'h1'
      ? { textContent: 'Platform settings' }
      : pageState('/github').doc.querySelector(selector);
  assert.equal(isRouteReady(expected, context), false);
  assert.equal(isRouteReady(expected, pageState('/settings/platform', { title: 'GitHub' })), false);
});
