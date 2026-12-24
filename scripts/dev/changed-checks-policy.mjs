/**
 * Dependency-aware, intentionally conservative PocketHost DEV gate planner.
 * Pure logic: no Git, filesystem or host operations.
 */
import { hostingDemoPaths } from '../quality/hosting-demo-fixture-paths.mjs';

// Reviewed server-side Vite adapters and their isolated HTTP regression suites.
const reviewedAdapters = new Map([
  ['dashboard-telemetry-api.ts', 'monitoring-api.test.mjs'],
  ['observability-api.ts', 'monitoring-api.test.mjs'],
  ['internet-connectivity-api.ts', 'monitoring-api.test.mjs'],
  ['site-fleet-api.ts', 'hosting-network-api.test.mjs'],
  ['network-access-api.ts', 'hosting-network-api.test.mjs'],
  ['node-project-api.ts', 'traffic-hosting-api.test.mjs'],
  ['node-project-read-route.ts', 'traffic-hosting-api.test.mjs'],
  ['node-github-preview.ts', 'node-github-source.test.mjs'],
  ['node-release-reviews.ts', 'node-build-preparer.test.mjs'],
  ['node-backup-action.ts', 'node-backup-export.test.mjs'],
  ['termux-admin-read.ts', 'node-backup-export.test.mjs'],
  ['node-sqlite-api.ts', 'node-sqlite-studio.test.mjs'],
  ['termux-admin-action.ts', 'termux-admin-api.test.mjs'],
  ['termux-admin-context.ts', 'termux-admin-api.test.mjs'],
  ['termux-admin-api.ts', 'termux-admin-api.test.mjs'],
  ['panel-auth-api.ts', 'panel-auth-plugin.test.mjs'],
  ['remote-panel-pilot.ts', 'remote-panel-pilot-integration.test.mjs'],
  ['termux-tools-api.ts', 'termux-shizuku-api.test.mjs'],
  ['host-snapshot-api.ts', 'termux-shizuku-api.test.mjs'],
  ['shizuku-companion-api.ts', 'termux-shizuku-api.test.mjs'],
]);

// Reviewed bundled Termux module and standard installation entrypoints.
// Each exact path maps to the isolated native and installer contracts.
// Other native/ops changes retain the conservative review policy.
const localAgentNativePaths = new Set([
  'native/local-agent/LICENSE',
  'native/local-agent/linux_agent/__init__.py',
  'native/local-agent/linux_agent/agent.py',
  'native/local-agent/linux_agent/config.py',
  'native/local-agent/linux_agent/execution_recovery.py',
  'native/local-agent/linux_agent/foundation/__init__.py',
  'native/local-agent/linux_agent/foundation/buffers.py',
  'native/local-agent/linux_agent/foundation/core.py',
  'native/local-agent/linux_agent/foundation/process.py',
  'native/local-agent/linux_agent/foundation/state_io.py',
  'native/local-agent/linux_agent/git_credentials.py',
  'native/local-agent/linux_agent/git_transport.py',
  'native/local-agent/linux_agent/host_git_retention.py',
  'native/local-agent/linux_agent/repository/__init__.py',
  'native/local-agent/linux_agent/repository/binding.py',
  'native/local-agent/linux_agent/resources.py',
  'native/local-agent/linux_agent/runtime/__init__.py',
  'native/local-agent/linux_agent/runtime/core.py',
  'native/local-agent/linux_agent/runtime/executor.py',
  'native/local-agent/linux_agent/runtime/output.py',
  'native/local-agent/linux_agent/runtime/progress.py',
  'native/local-agent/linux_agent/runtime/task_contract.py',
  'native/local-agent/linux_agent/runtime/telemetry.py',
  'native/local-agent/package.py',
  'native/local-agent/pair.py',
  'native/local-agent/prepare.py',
  'native/local-agent/termux_agent/__init__.py',
  'native/local-agent/termux_agent/__main__.py',
  'native/local-agent/termux_agent/agent.py',
  'native/local-agent/termux_agent/diagnostics.py',
  'native/local-agent/termux_agent/latency_watch.py',
  'native/local-agent/termux_agent/runtime.py',
  'native/local-agent/termux_agent/transport.py',
  'native/local-agent/tests/test_git_credentials.py',
  'native/local-agent/tests/test_linux_host_git_retention.py',
  'native/local-agent/tests/test_prepare.py',
  'native/local-agent/tests/test_termux_agent.py',
  'native/local-agent/tests/test_termux_latency_watch.py',
  'native/local-agent/tests/test_pair.py',
  'install.sh',
  'ops/termux/cold-bootstrap-standalone.mjs',
]);

// Root HTTP/host test fixtures follow the same importer-owned rule as admin helpers.
const rootQualityFixture = (file) => /^tests\/quality\/[a-z0-9][a-z0-9-]*-fixture\.mjs$/.test(file);

/** Dependency imports are relevant to changed source and shared test helpers.
 * A docs/test/script-only diff has direct conservative check mappings.
 */
export function needsChangedTestDependencies(paths, deletedPaths = []) {
  const deleted = new Set(deletedPaths);
  return paths.some(
    (file) =>
      !deleted.has(file) &&
      ((file.startsWith('src/') && /\.(?:ts|tsx|mjs)$/.test(file)) ||
        (file.startsWith('apps/admin/src/') && /\.(?:ts|tsx|js|jsx)$/.test(file)) ||
        (file.startsWith('apps/admin/tests/helpers/') && /\.tsx?$/.test(file)) ||
        rootQualityFixture(file)),
  );
}

export function planChangedChecks(
  paths,
  dependencies = {},
  { includeAdminLint = false, deletedPaths = [] } = {},
) {
  const deleted = new Set(deletedPaths);
  const changes = [...new Set(paths)].sort();
  const node = new Set();
  const ui = new Set();
  const review = [];
  const docs = [];
  const format = [];
  const rootLint = [];
  const adminLint = [];
  let rootTypes = false;
  let adminTypes = false;
  let boundaries = false;
  let structure = false;

  for (const file of changes) {
    if (
      typeof file !== 'string' ||
      !file ||
      file.startsWith('/') ||
      file.includes('\\') ||
      file.includes('\0') ||
      file.split('/').some((part) => !part || part === '.' || part === '..')
    ) {
      review.push('Invalid change path: ' + String(file));
      continue;
    }
    if (deleted.has(file)) {
      const browserSource =
        file.startsWith('apps/admin/src/app/') || file.startsWith('apps/admin/src/components/');
      const browserAsset =
        file.startsWith('apps/admin/public/') || file.startsWith('apps/admin/src/assets/');
      if (!browserSource && !browserAsset) {
        review.push('Deletion needs explicit impact review: ' + file);
      } else if (browserSource) {
        // Route removal needs navigation regression. Shared component and JSON
        // fixture removal needs type closure and the cheap route-preservation
        // contract, but must not trigger a broad navigation UI test by default.
        if (/\.(?:tsx?|jsx?|json)$/.test(file)) {
          adminTypes = true;
          node.add('tests/quality/admin-preservation.test.mjs');
          if (
            file.startsWith('apps/admin/src/app/') &&
            /\/(?:page|layout|route|index)\.(?:tsx?|jsx?)$/.test(file)
          ) {
            ui.add('tests/management-navigation.interaction.test.tsx');
          }
        } else if (/\.(?:css|scss)$/.test(file)) {
          // TypeScript does not prove stylesheet imports still resolve.
          review.push('Deleted UI stylesheet needs bundle impact review: ' + file);
        } else {
          // A deleted non-code route asset can be referenced from JSX/CSS
          // without a TypeScript import. Do not silently certify its removal.
          review.push('Deleted UI asset needs browser usage review: ' + file);
        }
      } else if (browserAsset) {
        review.push('Deleted UI asset needs browser usage review: ' + file);
      }
      continue;
    }
    const markdown = file.endsWith('.md');
    if (markdown && !file.startsWith('apps/admin/')) docs.push(file);
    if (
      /\.(?:md|mjs|js|ts|tsx|mts|json|css)$/.test(file) &&
      !file.endsWith('package-lock.json') &&
      !file.endsWith('pnpm-lock.yaml')
    ) {
      format.push(file);
    }

    if (hostingDemoPaths.has(file)) {
      node.add('tests/quality/hosting-demo-contract.test.mjs');
      continue;
    }

    if (localAgentNativePaths.has(file)) {
      structure = true;
      node.add('tests/quality/local-agent-native.test.mjs');
      node.add('tests/quality/standalone-installer.test.mjs');
      if (file.endsWith('.mjs')) rootLint.push(file);
      continue;
    }

    if (file.startsWith('tests/quality/') && file.endsWith('.test.mjs')) {
      node.add(file);
      rootLint.push(file);
      // A test-only edit must not need a repo-wide structure gate.
      continue;
    }
    if (rootQualityFixture(file)) {
      const matching = Object.entries(dependencies).filter(
        ([test, targets]) =>
          /^tests\/quality\/[^/]+\.test\.mjs$/.test(test) && targets.includes(file),
      );
      for (const [test] of matching) node.add(test);
      if (!matching.length) review.push('No known test dependency: ' + file);
      structure = true;
      rootLint.push(file);
      continue;
    }
    if (file.startsWith('apps/admin/tests/helpers/') && /\.tsx?$/.test(file)) {
      const matching = Object.entries(dependencies).filter(
        ([test, targets]) => test.startsWith('apps/admin/tests/') && targets.includes(file),
      );
      for (const [test] of matching) ui.add(test.slice('apps/admin/'.length));
      if (!matching.length) review.push('No known test dependency: ' + file);
      adminLint.push(file.slice('apps/admin/'.length));
      continue;
    }
    if (file.startsWith('apps/admin/tests/') && /\.test\.(tsx|ts)$/.test(file)) {
      ui.add(file.slice('apps/admin/'.length));
      adminLint.push(file.slice('apps/admin/'.length));
      continue;
    }
    if (file === 'src/modules/host/lan-control.d.mts') {
      rootTypes = true;
      adminTypes = true;
      boundaries = true;
      structure = true;
      node.add('tests/quality/lan-gateway.test.mjs');
      node.add('tests/quality/panel-auth-plugin.test.mjs');
      continue;
    }
    if (file === 'src/modules/host/quick-tunnel-session.d.mts') {
      rootTypes = true;
      adminTypes = true;
      boundaries = true;
      structure = true;
      node.add('tests/quality/quick-tunnel-session.test.mjs');
      node.add('tests/quality/hosting-network-api.test.mjs');
      continue;
    }
    if (
      [
        'src/modules/host/site-fleet-proxy.d.mts',
        'src/modules/host/public-static-origin.d.mts',
        'src/modules/host/public-node-origin.d.mts',
      ].includes(file)
    ) {
      rootTypes = true;
      adminTypes = true;
      boundaries = true;
      structure = true;
      node.add('tests/quality/public-static-origin.test.mjs');
      node.add('tests/quality/public-node-origin.test.mjs');
      continue;
    }
    if (file === 'src/modules/host/traffic-store.d.mts') {
      rootTypes = true;
      adminTypes = true;
      boundaries = true;
      structure = true;
      node.add('tests/quality/traffic-collector.test.mjs');
      continue;
    }
    if (file.startsWith('src/') && /\.(?:ts|tsx|mjs)$/.test(file)) {
      rootTypes ||= /\.(?:ts|tsx)$/.test(file);
      boundaries = true;
      structure = true;
      rootLint.push(file);
    } else if (file.startsWith('apps/admin/src/') && /\.(?:ts|tsx|js|jsx)$/.test(file)) {
      adminTypes = true;
      adminLint.push(file.slice('apps/admin/'.length));
      if (file.startsWith('apps/admin/src/app/projects/'))
        node.add('tests/quality/code-budgets.test.mjs');
    } else if (file.startsWith('apps/admin/src/') && /\.(?:css|scss)$/.test(file)) {
      // A formatter alone cannot establish that an edited stylesheet still
      // renders correctly. The static import graph does not validate CSS rules,
      // selectors, or responsive geometry; require an explicit visual scope.
      review.push('Stylesheet change needs browser layout impact review: ' + file);
    } else if (
      file.startsWith('apps/admin/plugins/') &&
      reviewedAdapters.has(file.slice('apps/admin/plugins/'.length))
    ) {
      // Server adapters are imported by root HTTP tests and by the Vite config.
      rootTypes = true;
      adminTypes = true;
      boundaries = true;
      structure = true;
      adminLint.push(file.slice('apps/admin/'.length));
      node.add('tests/quality/' + reviewedAdapters.get(file.slice('apps/admin/plugins/'.length)));
      if (
        [
          'apps/admin/plugins/node-project-api.ts',
          'apps/admin/plugins/node-project-read-route.ts',
        ].includes(file)
      )
        node.add('tests/quality/node-sqlite-studio.test.mjs');
      if (file === 'apps/admin/plugins/site-fleet-api.ts')
        node.add('tests/quality/traffic-hosting-api.test.mjs');
    } else if (file === 'apps/admin/vite.config.ts') {
      // This is the exact DEV API registration boundary. Changes require
      // typechecking, route-preservation and targeted service UI regression.
      // Other config or dependency changes remain MANUAL_REVIEW.
      adminTypes = true;
      adminLint.push('vite.config.ts');
      node.add('tests/quality/admin-preservation.test.mjs');
      ui.add('tests/termux-admin.interaction.test.tsx');
      ui.add('tests/protected-services-panel.interaction.test.tsx');
      ui.add('tests/system-dashboard.interaction.test.tsx');
    } else if (file.startsWith('scripts/') && file.endsWith('.mjs')) {
      rootLint.push(file);
      structure = true;
    } else if (file === 'ops/termux/panel-service.sh') {
      // Explicitly reviewed startup policy; fixture HTTP test also checks shell syntax.
      node.add('tests/quality/node-access-removal.test.mjs');
      structure = true;
    } else if (file === 'ops/termux/fast-flow.mjs' || file === 'ops/termux/refresh-panel.mjs') {
      // Exact reviewed orchestration entrypoints; other ops remain manual-review only.
      node.add(
        file.endsWith('fast-flow.mjs')
          ? 'tests/quality/dev-fast-flow.test.mjs'
          : 'tests/quality/panel-refresh-preflight.test.mjs',
      );
      rootLint.push(file);
      structure = true;
    } else if (file.startsWith('apps/admin/src/') || file.startsWith('apps/admin/public/')) {
      // Media and non-code content can change UI behavior with no import or
      // typecheck evidence. Demand a browser usage review, not a false PASS.
      review.push('UI asset/content change needs browser impact review: ' + file);
    } else if (!markdown) {
      review.push('Explicit impact review required: ' + file);
    }

    // Routes are also inspected as file contents by a Node contract test.
    if (
      [
        'apps/admin/src/config/routes.tsx',
        'apps/admin/src/config/navigation.ts',
        'apps/admin/index.html',
      ].includes(file)
    )
      node.add('tests/quality/admin-preservation.test.mjs');
    if (file.startsWith('scripts/dev/ui-sync')) node.add('tests/quality/dev-ui-sync.test.mjs');
    if (file === 'scripts/quality/check-ux-lock.mjs') {
      node.add('tests/quality/ux-lock.test.mjs');
      node.add('tests/quality/code-budgets.test.mjs');
    }
    if (file.startsWith('scripts/dev/changed-checks'))
      node.add('tests/quality/dev-changed-checks.test.mjs');
    if (file === 'scripts/quality/check-docs.mjs')
      node.add('tests/quality/dev-docs-changed.test.mjs');
    if (file.startsWith('scripts/dev/verify-changed'))
      node.add('tests/quality/dev-verify-changed.test.mjs');

    if (
      !markdown &&
      (file.startsWith('src/') ||
        (file.startsWith('apps/admin/src/') && /\.(?:ts|tsx|js|jsx)$/.test(file)))
    ) {
      const matching = Object.entries(dependencies).filter(([, targets]) => targets.includes(file));
      for (const [test] of matching) {
        if (test.startsWith('tests/quality/')) node.add(test);
        else if (test.startsWith('apps/admin/tests/')) ui.add(test.slice('apps/admin/'.length));
      }
      if (
        !matching.length &&
        !node.has('tests/quality/admin-preservation.test.mjs') &&
        !file.endsWith('.css')
      )
        review.push('No known test dependency: ' + file);
    }
  }

  const commands = [];
  function add(label, cwd, argv) {
    commands.push({ label, cwd, argv });
  }
  if (structure) add('structure', '.', ['node', 'scripts/quality/check-structure.mjs']);
  if (docs.length)
    add('docs', '.', ['node', 'scripts/quality/check-docs.mjs', '--changed', ...docs]);
  if (boundaries) add('boundaries', '.', ['node', 'scripts/quality/check-boundaries.mjs']);
  if (node.size) add('node tests', '.', ['node', '--test', ...[...node].sort()]);
  if (ui.size) add('ui tests', 'apps/admin', ['npm', 'run', 'test:ui', '--', ...[...ui].sort()]);
  if (rootTypes)
    add('root incremental typecheck', '.', [
      'npm',
      'run',
      'typecheck',
      '--',
      '--incremental',
      '--tsBuildInfoFile',
      '.tmp/root-typecheck.tsbuildinfo',
    ]);
  if (adminTypes)
    add('admin incremental typecheck', 'apps/admin', [
      'npm',
      'exec',
      '--no',
      '--',
      'tsc',
      '-b',
      '--pretty',
      'false',
    ]);
  if (rootLint.length)
    add('root changed-file lint', '.', [
      'npm',
      'exec',
      '--no',
      '--',
      'eslint',
      ...[...new Set(rootLint)].sort(),
    ]);
  if (includeAdminLint && adminLint.length)
    add('admin changed-file lint', 'apps/admin', [
      'npm',
      'exec',
      '--no',
      '--',
      'eslint',
      ...[...new Set(adminLint)].sort(),
    ]);
  if (docs.length)
    add('changed markdown lint', '.', ['npm', 'exec', '--no', '--', 'markdownlint-cli2', ...docs]);
  if (format.length)
    add('changed-file format', '.', [
      'npm',
      'exec',
      '--no',
      '--',
      'prettier',
      '--check',
      ...format,
    ]);
  return { changed: changes, commands, review };
}
