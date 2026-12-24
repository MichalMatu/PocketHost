import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canNavigateDetailTab,
  detailRoutes,
  resolveDetailRoute,
  validateDetailSelection,
} from '../../scripts/test-lab/detail-routes.mjs';
import { screenshotName, isAllowedScreenshotName } from '../../scripts/test-lab/artifact-names.mjs';

const site = { id: 'site-' + 'a'.repeat(32) };
const node = { id: 'node-' + 'b'.repeat(32) };

test('fixed detail aliases resolve only one owned valid project and a fixed tab', () => {
  for (const [alias, [kind, query, tab]] of Object.entries(detailRoutes)) {
    if (kind === 'python') continue;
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
  assert.equal(canNavigateDetailTab(overview, { ...files, search: '?tab=unlisted' }), false);
  assert.equal(canNavigateDetailTab(files, resolveDetailRoute('sitesettings', catalog)), true);
  assert.equal(canNavigateDetailTab(overview, { ...files, tab: 'Publish' }), false);
  assert.equal(
    canNavigateDetailTab(overview, { ...files, path: '/sites/site-' + 'b'.repeat(32) }),
    false,
  );
});

test('Hosting detail audit covers all eight Static and nine Node tabs', () => {
  const aliases = Object.keys(detailRoutes);
  assert.equal(aliases.filter((x) => x.startsWith('site')).length, 8);
  assert.equal(aliases.filter((x) => x.startsWith('node')).length, 9);
  assert.deepEqual(detailRoutes.sitedeployments, ['sites', 'deployments', 'Deployments']);
  assert.deepEqual(detailRoutes.sitebackups, ['sites', 'backups', 'Backups']);
  assert.deepEqual(detailRoutes.sitesettings, ['sites', 'settings', 'Settings']);
  assert.deepEqual(detailRoutes.nodedeployments, ['projects', 'deployments', 'Deployments']);
  assert.deepEqual(detailRoutes.nodedata, ['projects', 'data', 'Data']);
  assert.deepEqual(detailRoutes.nodepublic, ['projects', 'public-access', 'Public access']);
  assert.deepEqual(detailRoutes.nodesettings, ['projects', 'settings', 'Settings']);
});

test('explicit Static audit slot requires exact unique owned inventory and stable ID order', () => {
  const other = { id: 'site-' + 'c'.repeat(32) };
  const catalog = { sites: [other, site] };
  assert.equal(resolveDetailRoute('siteoverview', catalog), null);
  assert.equal(resolveDetailRoute('siteoverview', catalog, '1/2').path, '/sites/' + site.id);
  assert.equal(resolveDetailRoute('sitefiles', catalog, '2/2').path, '/sites/' + other.id);
  for (const slot of ['1/1', '3/2', '0/2', '1/9', 'site-' + 'a'.repeat(32)]) {
    assert.equal(resolveDetailRoute('siteoverview', catalog, slot), null);
  }
  assert.equal(resolveDetailRoute('nodeoverview', { projects: [node] }, '1/1'), null);
  assert.equal(resolveDetailRoute('siteoverview', { sites: [site, site] }, '1/2'), null);
  assert.equal(resolveDetailRoute('siteoverview', { sites: [site, node] }, '1/2'), null);
});

test('Python detail audit resolves only explicit slots of an exact trusted owned inventory', () => {
  const first = { id: 'python-' + 'a'.repeat(32), kind: 'python' };
  const second = { id: 'python-' + 'b'.repeat(32), kind: 'python' };
  const catalog = { accessMode: 'trusted-lan', projects: [second, first] };
  const aliases = Object.entries(detailRoutes).filter(([, [kind]]) => kind === 'python');
  assert.equal(aliases.length, 8);
  assert.deepEqual(detailRoutes.pythonpublic, ['python', 'public-access', 'Public access']);
  for (const [alias, [, query, tab]] of aliases) {
    for (const [slot, entry] of [
      ['1/2', first],
      ['2/2', second],
    ]) {
      assert.deepEqual(resolveDetailRoute(alias, catalog, null, slot), {
        path: '/projects',
        search: '?runtime=python&project=' + entry.id + '&tab=' + query,
        title: 'Application details',
        tab,
      });
      assert.equal(isAllowedScreenshotName(screenshotName(alias, 'mobile')), true);
    }
    for (const slot of [null, '1/1', '3/2', first.id]) {
      assert.equal(resolveDetailRoute(alias, catalog, null, slot), null);
    }
    for (const projects of [[], [first], [first, first], [first, node], [first, second, first]]) {
      assert.equal(resolveDetailRoute(alias, { ...catalog, projects }, null, '1/2'), null);
    }
    assert.equal(
      resolveDetailRoute(alias, { ...catalog, accessMode: 'protected' }, null, '1/2'),
      null,
    );
    assert.equal(resolveDetailRoute(alias, catalog, '1/2', '1/2'), null);
  }
  assert.equal(resolveDetailRoute('pythontraffic?tab=settings', catalog, null, '1/2'), null);
  assert.equal(resolveDetailRoute('siteoverview', { sites: [site] }, null, '1/2'), null);
  // Python uses document navigation only; generic SPA tab matching must not
  // confuse two project identities on the shared /projects pathname.
  assert.equal(
    canNavigateDetailTab(
      resolveDetailRoute('pythonoverview', catalog, null, '1/2'),
      resolveDetailRoute('pythontraffic', catalog, null, '2/2'),
    ),
    false,
  );
});

test('Node audit slots and larger exact Python inventories retain deterministic and mixed-identity refusal', () => {
  const nodes = ['d', 'b', 'e', 'a', 'c'].map((x) => ({ id: 'node-' + x.repeat(32) }));
  const python = ['d', 'b', 'a', 'c'].map((x) => ({
    id: 'python-' + x.repeat(32),
    kind: 'python',
  }));
  assert.equal(resolveDetailRoute('nodeoverview', { projects: nodes }), null);
  assert.equal(
    resolveDetailRoute('nodeoverview', { projects: nodes }, null, null, '1/5').path,
    '/projects/node-' + 'a'.repeat(32),
  );
  assert.equal(
    resolveDetailRoute('nodebuild', { projects: nodes }, null, null, '5/5').path,
    '/projects/node-' + 'e'.repeat(32),
  );
  assert.equal(
    resolveDetailRoute(
      'pythonoverview',
      { accessMode: 'trusted-lan', projects: python },
      null,
      '4/4',
    ).search,
    '?runtime=python&project=python-' + 'd'.repeat(32) + '&tab=overview',
  );
  for (const slot of ['1/4', '6/5', '1/9', 'abc'])
    assert.equal(resolveDetailRoute('nodeoverview', { projects: nodes }, null, null, slot), null);
  assert.equal(
    resolveDetailRoute(
      'nodeoverview',
      { projects: [...nodes.slice(0, 4), nodes[0]] },
      null,
      null,
      '1/5',
    ),
    null,
  );
  assert.equal(
    resolveDetailRoute(
      'nodeoverview',
      { projects: [...nodes.slice(0, 4), python[0]] },
      null,
      null,
      '1/5',
    ),
    null,
  );
  assert.equal(
    resolveDetailRoute(
      'pythonoverview',
      { accessMode: 'protected', projects: python },
      null,
      '4/4',
    ),
    null,
  );
  assert.equal(
    resolveDetailRoute(
      'pythonoverview',
      { accessMode: 'trusted-lan', projects: python },
      null,
      '4/4',
      '1/5',
    ),
    null,
  );
  assert.equal(resolveDetailRoute('nodeoverview', { projects: nodes }, '1/5', null, '1/5'), null);
  validateDetailSelection(['nodeoverview', 'nodesource'], {
    siteSlot: null,
    nodeSlot: '1/5',
    pythonSlot: null,
    detailSpa: true,
  });
  validateDetailSelection(['pythonoverview'], {
    siteSlot: null,
    nodeSlot: null,
    pythonSlot: '4/4',
    detailSpa: false,
  });
  assert.throws(() =>
    validateDetailSelection(['nodeoverview', 'github'], {
      siteSlot: null,
      nodeSlot: '1/5',
      pythonSlot: null,
      detailSpa: false,
    }),
  );
  assert.throws(() =>
    validateDetailSelection(['pythonoverview'], {
      siteSlot: null,
      nodeSlot: null,
      pythonSlot: '4/4',
      detailSpa: true,
    }),
  );
  assert.throws(() =>
    validateDetailSelection(['pythonoverview'], {
      siteSlot: null,
      nodeSlot: null,
      pythonSlot: '5/4',
      detailSpa: false,
    }),
  );
});
