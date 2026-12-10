import test from 'node:test';
import assert from 'node:assert/strict';
import {
  routePaths,
  screenshotName,
  isAllowedScreenshotName,
} from '../../scripts/test-lab/artifact-names.mjs';

test('Test Lab permits exact top/middle/bottom viewport screenshots for known routes only', () => {
  for (const route of [
    'dashboard',
    'monitoring',
    'addproject',
    'sites',
    'addwebsite',
    'projects',
    'addapplication',
    'pythonprojects',
    'addpython',
    'nodebackups',
    'nodediagnostics',
    'logs',
    'runit',
    'cloudflare',
    'ssh',
    'mqtt',
    'agent',
    'shizuku',
    'phone',
    'packages',
    'files',
    'terminal',
    'backups',
    'agents',
    'platform',
    'network',
    'appearance',
  ]) {
    for (const viewport of ['mobile', 'tablet', 'desktop']) {
      const top = screenshotName(route, viewport);
      const middle = screenshotName(route, viewport, 'middle');
      const bottom = screenshotName(route, viewport, 'bottom');
      assert.equal(top, route + '-' + viewport + '.png');
      assert.equal(middle, route + '-' + viewport + '-middle.png');
      assert.equal(bottom, route + '-' + viewport + '-bottom.png');
      assert.equal(isAllowedScreenshotName(top), true);
      assert.equal(isAllowedScreenshotName(middle), true);
      assert.equal(isAllowedScreenshotName(bottom), true);
    }
  }
  for (const viewport of ['mobile', 'tablet', 'desktop']) {
    const create = screenshotName('projects', viewport, 'create-panel');
    assert.equal(create, 'projects-' + viewport + '-create-panel.png');
    assert.equal(isAllowedScreenshotName(create), true);
  }
});

test('Test Lab never accepts path escape or arbitrary screenshot selection', () => {
  for (const value of [
    '../network-mobile.png',
    'network-mobile.png/../../x',
    'network-mobile-bottom.jpg',
    'network-mobile-bottom-bottom.png',
    'network-mobile-middle-middle.png',
    'network-mobile-center.png',
    'network-mobile-create-panel.png',
    'projects-wide-create-panel.png',
    'projects-mobile-create-panel.jpg',
    'projects-mobile-create-panel.png/../x',
    'unknown-mobile.png',
    'services-mobile.png',
    'deployments-mobile.png',
    'hosting-mobile.png',
    'dashboard-wide.png',
    '/dashboard-mobile.png',
    'dashboard-mobile.png?token=secret',
    '',
  ]) {
    assert.equal(isAllowedScreenshotName(value), false, value);
  }
  assert.equal(isAllowedScreenshotName(null), false);
  assert.throws(() => screenshotName('../dashboard', 'mobile'));
  assert.throws(() => screenshotName('hosting', 'mobile'));
  assert.throws(() => screenshotName('dashboard', 'wide'));
  assert.throws(() => screenshotName('dashboard', 'mobile', 'full'));
  assert.throws(() => screenshotName('dashboard', 'mobile', 'center'));
  assert.throws(() => screenshotName('dashboard', 'mobile', 'create-panel'));
});

test('Test Lab route registry covers navigation without dynamic or unscoped URLs', () => {
  assert.deepEqual(Object.keys(routePaths), [
    'dashboard',
    'monitoring',
    'addproject',
    'sites',
    'addwebsite',
    'projects',
    'addapplication',
    'pythonprojects',
    'addpython',
    'nodebackups',
    'nodediagnostics',
    'logs',
    'runit',
    'cloudflare',
    'ssh',
    'mqtt',
    'agent',
    'shizuku',
    'phone',
    'packages',
    'files',
    'terminal',
    'backups',
    'agents',
    'platform',
    'network',
    'appearance',
  ]);
  assert.equal(routePaths.monitoring, '/observability');
  assert.equal(routePaths.phone, '/phone-settings');
  assert.equal(routePaths.appearance, '/settings/appearance');
  assert.equal(new Set(Object.values(routePaths)).size, Object.keys(routePaths).length);
  assert.equal(routePaths.pythonprojects, '/projects?runtime=python');
  assert.equal(routePaths.addpython, '/projects/new?runtime=python');
  for (const [alias, path] of Object.entries(routePaths)) {
    if (alias === 'pythonprojects' || alias === 'addpython') continue;
    assert.match(path, new RegExp('^/[a-z][a-z/-]*
});

test('mobile menu screenshot is allowed for known routes at mobile size only', () => {
  for (const route of Object.keys(routePaths)) {
    const name = screenshotName(route, 'mobile', 'menu');
    assert.equal(name, route + '-mobile-menu.png');
    assert.equal(isAllowedScreenshotName(name), true);
    for (const size of ['tablet', 'desktop']) {
      assert.throws(() => screenshotName(route, size, 'menu'));
      assert.equal(isAllowedScreenshotName(route + '-' + size + '-menu.png'), false);
    }
  }
  assert.equal(isAllowedScreenshotName('other-mobile-menu.png'), false);
  assert.equal(isAllowedScreenshotName('projects-mobile-menu-menu.png'), false);
});

test('command search screenshot is restricted to dashboard viewports', () => {
  for (const viewport of ['mobile', 'tablet', 'desktop']) {
    const name = screenshotName('dashboard', viewport, 'command-search');
    assert.equal(name, 'dashboard-' + viewport + '-command-search.png');
    assert.equal(isAllowedScreenshotName(name), true);
    assert.throws(() => screenshotName('projects', viewport, 'command-search'));
    assert.equal(isAllowedScreenshotName('projects-' + viewport + '-command-search.png'), false);
  }
  assert.equal(isAllowedScreenshotName('dashboard-mobile-command-search-menu.png'), false);
});
));
  }
});

test('mobile menu screenshot is allowed for known routes at mobile size only', () => {
  for (const route of Object.keys(routePaths)) {
    const name = screenshotName(route, 'mobile', 'menu');
    assert.equal(name, route + '-mobile-menu.png');
    assert.equal(isAllowedScreenshotName(name), true);
    for (const size of ['tablet', 'desktop']) {
      assert.throws(() => screenshotName(route, size, 'menu'));
      assert.equal(isAllowedScreenshotName(route + '-' + size + '-menu.png'), false);
    }
  }
  assert.equal(isAllowedScreenshotName('other-mobile-menu.png'), false);
  assert.equal(isAllowedScreenshotName('projects-mobile-menu-menu.png'), false);
});

test('command search screenshot is restricted to dashboard viewports', () => {
  for (const viewport of ['mobile', 'tablet', 'desktop']) {
    const name = screenshotName('dashboard', viewport, 'command-search');
    assert.equal(name, 'dashboard-' + viewport + '-command-search.png');
    assert.equal(isAllowedScreenshotName(name), true);
    assert.throws(() => screenshotName('projects', viewport, 'command-search'));
    assert.equal(isAllowedScreenshotName('projects-' + viewport + '-command-search.png'), false);
  }
  assert.equal(isAllowedScreenshotName('dashboard-mobile-command-search-menu.png'), false);
});
