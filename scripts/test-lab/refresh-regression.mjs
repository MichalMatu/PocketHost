#!/usr/bin/env node
/** Read-only browser E2E regression: replay bounded GET snapshots with a deliberate delay. */
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { routePaths } from './artifact-names.mjs';
import { detailRoutes, resolveDetailRoute } from './detail-routes.mjs';
import { fixedRouteExpectation, isRouteReady } from './route-readiness.mjs';
import {
  finishRefreshGeometry,
  installRefreshGeometry,
  qualifiesRefresh,
} from './refresh-geometry.mjs';

const screens = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1440, height: 900 },
];
const shizukuApi = /^\/api\/v1\/shizuku\/(?:status|apps|system)$/;
const projectApi = /^\/api\/v1\/(?:sites|node-projects)(?:\/[^/]+(?:\/[^/]+)?)?$/;
const catalogPath = '/api/v1/termux-admin?mode=capability-catalog';
const isCatalog = (url) => url.pathname + url.search === catalogPath;
const cases = Object.freeze({
  packages: {
    route: 'packages',
    catalog: true,
    api: /^\/api\/v1\/(?:observability|termux-admin|termux-tools\/capabilities\/packages)\/?$/,
  },
  'shizuku-error': {
    route: 'shizuku',
    tab: 'Diagnostics',
    failure: true,
    api: shizukuApi,
  },
  'shizuku-diagnostics': {
    route: 'shizuku',
    tab: 'Diagnostics',
    button: 'Run diagnostics',
    failure: true,
    api: shizukuApi,
  },
  network: { route: 'network', api: /^\/api\/v1\/network-access$/ },
  sites: { route: 'sites', api: projectApi },
  projects: { route: 'projects', api: projectApi },
  phone: { route: 'phone', api: shizukuApi },
  logs: { route: 'logs', api: projectApi },
  sitetraffic: { route: 'sitetraffic', api: projectApi, traffic: true },
  nodetraffic: { route: 'nodetraffic', api: projectApi, traffic: true },
  nodeoverview: { route: 'nodeoverview', api: projectApi },
  nodesource: { route: 'nodesource', api: projectApi },
  nodebuild: { route: 'nodebuild', api: projectApi, buildReviews: true },
  nodedeployments: { route: 'nodedeployments', api: projectApi },
  nodelogs: { route: 'nodelogs', api: projectApi },
  nodedata: { route: 'nodedata', api: projectApi },
  nodepublic: { route: 'nodepublic', api: projectApi },
  nodesettings: { route: 'nodesettings', api: projectApi },
  sitepublic: { route: 'sitepublic', api: projectApi },
});

export function refreshOptions(argv) {
  const args = Object.create(null);
  for (const input of argv) {
    const match = /^--(base|sha|cases)=(.+)$/.exec(input);
    if (!match || Object.hasOwn(args, match[1])) throw Error('Invalid argument');
    args[match[1]] = match[2];
  }
  if (!/^[0-9a-f]{40}$/.test(args.sha ?? '')) throw Error('Exact SHA required');
  const url = new URL(args.base);
  const numbers = url.hostname.split('.').map(Number);
  const privateHost =
    url.hostname === 'localhost' ||
    (numbers.length === 4 &&
      numbers.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) &&
      (numbers[0] === 127 ||
        numbers[0] === 10 ||
        (numbers[0] === 192 && numbers[1] === 168) ||
        (numbers[0] === 172 && numbers[1] >= 16 && numbers[1] <= 31)));
  if (
    url.protocol !== 'http:' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    !privateHost
  )
    throw Error('Only private HTTP origin allowed');
  const selected = (args.cases ?? '').split(',');
  if (
    !selected.length ||
    selected.length > 10 ||
    new Set(selected).size !== selected.length ||
    selected.some((name) => !Object.hasOwn(cases, name))
  )
    throw Error('Case not allowlisted');
  return { origin: url.origin, sha: args.sha, selected };
}

/** A local deterministic chart fixture; never sent to the device or used for writes. */
export function trafficFixture(url) {
  const pattern = /^\/api\/v1\/(sites|node-projects)\/((?:site|node)-[a-f0-9]{32})\/traffic$/;
  const match = pattern.exec(url.pathname);
  const range = url.searchParams.get('range');
  if (
    !match ||
    (match[1] === 'sites') !== match[2].startsWith('site-') ||
    !['24h', '7d'].includes(range)
  )
    return null;
  const at = 1764000000000;
  return {
    projectId: match[2],
    state: 'available',
    current: false,
    persistedAt: at + 1000,
    summary: {
      range,
      from: at - (range === '24h' ? 23 : 167) * 3600000,
      observedAt: at + 2000,
      startedAt: at,
      lastAt: at + 1000,
      requests: 3,
      bytes: 128,
      rps: null,
      statuses: [[200, 3]],
      topPaths: [['/health', 3]],
      otherPaths: 0,
      history: [{ at, requests: 3, bytes: 128 }],
    },
  };
}

/** Both review GETs must belong to the exact resolved single project. */
export function buildReviewKind(url, projectPath) {
  if (!/^\/projects\/node-[a-f0-9]{32}$/.test(projectPath ?? '') || url.search) return null;
  const prefix = '/api/v1/node-projects/' + projectPath.split('/').at(-1) + '/';
  if (url.pathname === prefix + 'dependency-review') return 'dependency';
  if (url.pathname === prefix + 'build-review') return 'build';
  return null;
}

export function replayedBothBuildReviews(before, after) {
  return after.dependency > before.dependency && after.build > before.build;
}

/** Accept the legacy live baseline and the new semantic current-review marker. */
export async function waitForBuildReviews(page) {
  await page
    .getByText('Current candidate: dependencies checked.', { exact: true })
    .or(page.locator('[aria-label="Dependency verification"][data-review-state="checked"]'))
    .waitFor();
  await page
    .getByText('Current candidate: build checked.', { exact: true })
    .or(page.locator('[aria-label="Build verification"][data-review-state="checked"]'))
    .waitFor();
}

async function quiet(state, before, timeout = 35000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    const settled = state.active === 0 && Date.now() - state.activity >= 850;
    if (state.requests > before && settled) return;
    await sleep(100);
  }
  throw Error('Read did not settle');
}

async function detailRoute(context, origin, alias) {
  const [kind] = detailRoutes[alias];
  const endpoint = kind === 'sites' ? 'sites' : 'node-projects';
  const response = await context.request.get(origin + '/api/v1/' + endpoint, {
    timeout: 10000,
    maxRedirects: 0,
  });
  try {
    if (!response.ok()) throw Error('Catalog unavailable');
    const resolved = resolveDetailRoute(alias, await response.json());
    if (!resolved) throw Error('Single owned project required');
    return resolved;
  } finally {
    await response.dispose();
  }
}

async function inspectCase(browser, config, name) {
  const scenario = cases[name];
  const context = await browser.newContext({
    viewport: { width: screens[2].width, height: screens[2].height },
    serviceWorkers: 'block',
    acceptDownloads: false,
  });
  const state = {
    phase: 'record',
    active: 0,
    activity: Date.now(),
    requests: 0,
    replayed: 0,
    catalogReplayed: 0,
    catalogHttp: null,
    catalogRequests: 0,
    unknown: 0,
    writes: 0,
    bytes: 0,
    errors: 0,
  };
  const snapshots = new Map();
  const buildReads = { dependency: 0, build: 0 };
  let projectPath = null;
  const rows = [];
  let stage = 'interception';
  try {
    await context.route('**/*', async (route) => {
      const request = route.request();
      const method = request.method();
      if (!['GET', 'HEAD'].includes(method)) {
        state.writes++;
        return route.abort();
      }
      const address = request.url();
      if (address.startsWith('data:') || address.startsWith('blob:')) return route.continue();
      const url = new URL(address);
      if (url.origin !== config.origin) return route.abort();
      if (method !== 'GET' || !scenario.api.test(url.pathname)) return route.continue();
      state.active++;
      state.requests++;
      if (isCatalog(url)) state.catalogRequests++;
      state.activity = Date.now();
      try {
        if (state.requests > 160) throw Error('Read count cap');
        const key = url.href;
        if (state.phase === 'replay') {
          await sleep(700);
          const recorded = snapshots.get(key);
          if (!recorded) {
            state.unknown++;
            return await route.abort();
          }
          state.replayed++;
          if (isCatalog(url)) state.catalogReplayed++;
          await route.fulfill(recorded);
          const kind = scenario.buildReviews ? buildReviewKind(url, projectPath) : null;
          if (kind) buildReads[kind]++;
          return;
        }
        let recorded;
        const fixture = scenario.traffic ? trafficFixture(url) : null;
        if (scenario.failure) {
          recorded = { status: 503, contentType: 'application/json', body: '{}' };
        } else if (fixture) {
          recorded = {
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(fixture),
          };
        } else {
          const response = await route.fetch({ timeout: 18000, maxRedirects: 0 });
          if (isCatalog(url)) state.catalogHttp = response.status();
          const body = await response.body();
          if (body.length > 2 * 1024 * 1024 || state.bytes + body.length > 16 * 1024 * 1024) {
            await response.dispose();
            throw Error('Snapshot size cap');
          }
          if (response.status() >= 300 && response.status() < 400) {
            await response.dispose();
            throw Error('Redirect denied');
          }
          state.bytes += body.length;
          // APIResponse remains local in this disposable context.
          recorded = { response };
        }
        const previous = snapshots.get(key);
        if (previous?.response) await previous.response.dispose();
        snapshots.set(key, recorded);
        await route.fulfill(recorded);
      } catch {
        state.unknown++;
        await route.abort().catch(() => {});
      } finally {
        state.active--;
        state.activity = Date.now();
      }
    });
    stage = 'navigation';
    const page = await context.newPage();
    page.on('pageerror', () => {
      state.errors++;
    });
    const expected = Object.hasOwn(detailRoutes, scenario.route)
      ? await detailRoute(context, config.origin, scenario.route)
      : fixedRouteExpectation(scenario.route, routePaths[scenario.route]);
    if (scenario.buildReviews) projectPath = expected.path;
    await page.goto(config.origin + expected.path + (expected.search ?? ''), {
      waitUntil: 'domcontentloaded',
      timeout: 25000,
    });
    stage = 'route-readiness';
    await page.waitForFunction(isRouteReady, expected, { timeout: 18000 });
    stage = 'initial-read-settle';
    await quiet(state, 0);
    stage = 'route-specific-baseline';
    if (scenario.tab) {
      const before = state.requests;
      await page.getByRole('tab', { name: scenario.tab, exact: true }).click();
      await quiet(state, before);
      const panel = page.locator('#android-module-panel');
      await panel.getByText('Bridge API unavailable', { exact: true }).waitFor();
      const diagnostics = panel.getByRole('button', { name: 'Run diagnostics', exact: true });
      await diagnostics.and(page.locator('button[aria-busy="false"]')).waitFor();
      const failedProbes = panel.getByRole('status').filter({ hasText: /^HTTP 503$/ });
      if ((await failedProbes.count()) !== 3) throw Error('Diagnostics fixture not verified');
    }
    if (scenario.traffic) await page.getByRole('img', { name: 'HTTP requests per hour' }).waitFor();
    const buildChecked = () => waitForBuildReviews(page);
    if (scenario.buildReviews) {
      await buildChecked();
      const kinds = new Set(
        [...snapshots.keys()].map((key) => buildReviewKind(new URL(key), projectPath)),
      );
      if (!kinds.has('dependency') || !kinds.has('build'))
        throw Error('Review baseline unavailable');
    }
    const catalogTable = page.getByRole('table', { name: 'Integration catalog', exact: true });
    if (scenario.catalog) {
      stage = 'catalog-detected-row';
      await catalogTable.getByText('Detected', { exact: true }).first().waitFor({ timeout: 15000 });
      stage = 'catalog-snapshot';
      if (
        (await catalogTable.locator('tbody tr').count()) !== 14 ||
        !snapshots.has(config.origin + catalogPath)
      )
        throw Error('Catalog baseline unavailable');
    }
    stage = 'baseline-validation';
    const invalidBaseline = state.unknown || state.writes || state.errors || !snapshots.size;
    if (invalidBaseline) throw Error('Baseline unavailable');
    const source = scenario.failure ? '503-fixture' : 'recorded-get';
    const fixtureSource = scenario.traffic ? 'chart-fixture' : source;
    for (const viewport of screens) {
      stage = 'refresh-' + viewport.name;
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await sleep(350);
      const action = page.getByRole('button', { name: scenario.button ?? 'Refresh', exact: true });
      await action.scrollIntoViewIfNeeded();
      const catalogBefore = scenario.catalog ? await catalogTable.innerText() : null;
      await page.evaluate(installRefreshGeometry);
      const before = { ...state };
      const beforeBuild = { ...buildReads };
      state.phase = 'replay';
      let settled = false;
      try {
        await action.click({ timeout: 5000 });
        await quiet(state, before.requests);
        if (scenario.buildReviews) await buildChecked();
        settled = true;
      } catch {
        // A missing or stalled cycle is not a pass.
      }
      const geometry = await page.evaluate(finishRefreshGeometry).catch(() => null);
      const replayed = state.replayed - before.replayed;
      const unknown = state.unknown - before.unknown;
      const writes = state.writes - before.writes;
      const errors = state.errors - before.errors;
      const catalogStable =
        !scenario.catalog ||
        (state.catalogReplayed > before.catalogReplayed &&
          (await catalogTable.innerText()) === catalogBefore);
      const buildStable =
        !scenario.buildReviews || replayedBothBuildReviews(beforeBuild, buildReads);
      rows.push({
        case: name,
        viewport: viewport.name,
        source: fixtureSource,
        status:
          settled &&
          catalogStable &&
          buildStable &&
          errors === 0 &&
          qualifiesRefresh(geometry, replayed, unknown, writes)
            ? 'PASS'
            : 'REVIEW',
        settled,
        ...(scenario.buildReviews
          ? {
              buildStable,
              dependencyReplayed: buildReads.dependency - beforeBuild.dependency,
              buildReplayed: buildReads.build - beforeBuild.build,
            }
          : {}),
        ...(scenario.catalog
          ? { catalogStable, catalogReplayed: state.catalogReplayed - before.catalogReplayed }
          : {}),
        replayed,
        unknown,
        writes,
        errors,
        geometry,
      });
    }
  } catch {
    // No URLs, payloads, private text, screenshots or raw exceptions in receipts.
    rows.push({
      case: name,
      status: 'UNQUALIFIED',
      reason: 'Baseline or browser unavailable',
      ...(scenario.catalog
        ? {
            stage,
            catalogHttp: state.catalogHttp,
            catalogRequests: state.catalogRequests,
            snapshotCount: snapshots.size,
            requests: state.requests,
            unknown: state.unknown,
            writes: state.writes,
            errors: state.errors,
          }
        : {}),
    });
  } finally {
    for (const value of snapshots.values()) await value.response?.dispose();
    await context.close();
  }
  return rows;
}

async function main() {
  const config = refreshOptions(process.argv.slice(2));
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({
    executablePath:
      process.env.POCKETHOST_LAB_CHROME ||
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
  });
  const results = [];
  try {
    for (const name of config.selected) results.push(...(await inspectCase(browser, config, name)));
  } finally {
    await browser.close();
  }
  const passed = results.filter((row) => row.status === 'PASS').length;
  const expected = config.selected.length * screens.length;
  const status = passed === expected && results.length === expected ? 'PASS' : 'REVIEW';
  process.stdout.write(
    JSON.stringify({
      kind: 'PocketHostRefreshRegression',
      sourceSha: config.sha,
      readOnly: true,
      transfer: 'metadata-only',
      delayMs: 700,
      tolerancePx: 2,
      maxShiftScore: 0.02,
      cases: config.selected,
      expected,
      passed,
      status,
      results,
    }) + '\n',
  );
  if (status !== 'PASS') process.exitCode = 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(() => {
    process.stderr.write('PocketHost refresh regression: browser or configuration unavailable\n');
    process.exitCode = 1;
  });
