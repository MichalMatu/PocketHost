import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

// The accepted UX closeout. Never advance this implicitly to the last commit.
export const UX_BASELINE = '0bd20b69cca0770a28d0ad4f940fbd32eaed5bd7';
const sha = /^[0-9a-f]{40}$/;
const feature = /^apps\/admin\/src\/app\/.+\.(?:ts|tsx|js|jsx)$/;
const plugin = /^apps\/admin\/plugins\/.+\.ts$/;
// Owner-approved narrow system dialog and S8C latency exceptions, 5 December 2026.
// Status is relative to the unchanged accepted baseline.
const approvedSharedPaths = new Map([
  ['apps/admin/src/components/action-confirmation.tsx', 'A'],
  ['apps/admin/src/components/public-access-panel.tsx', 'M'],
  ['apps/admin/src/components/traffic-panel.tsx', 'M'],
  ['apps/admin/src/lib/traffic-analytics.ts', 'M'],
]);

// Owner-approved 7 December Demo retirement; the immutable baseline stays fixed.
const approvedDemoRemovals = new Set([
  'apps/admin/src/app/owned-site/page.tsx',
  'apps/admin/src/lib/owned-project-schema.ts',
  'apps/admin/src/lib/owned-site-schema.ts',
]);
const approvedDemoConfigEdits = new Map([
  [
    'apps/admin/src/config/routes.tsx',
    [
      '  // PocketHost-owned test site; opt-in DEV-only actions (no external service controls)\n' +
        '  { path: "/owned-site", lazy: page(() => import("@/app/owned-site/page")) },\n',
    ],
  ],
  [
    'apps/admin/vite.config.ts',
    ['import { ownedDemoApi } from "./plugins/owned-demo-api.ts"\n', 'ownedDemoApi(), '],
  ],
]);

// Owner-approved 10 December Python HTTP registration, after exact Demo removal.
// No other Vite changes are admitted; the immutable accepted baseline stays fixed.
function approvedPythonRegistration(source) {
  const importAnchor = 'import { defineConfig } from "vite"\n';
  const pluginAnchor =
    'androidActionApi(), networkAccessApi(), termuxToolsApi(), termuxAdminApi()],';
  if (source.split(importAnchor).length !== 2 || source.split(pluginAnchor).length !== 2)
    return null;
  return source
    .replace(
      importAnchor,
      importAnchor +
        'import { createPythonProjectHttpApi } from "../../src/modules/host/python-project-http.ts"\n',
    )
    .replace(
      pluginAnchor,
      'androidActionApi(), networkAccessApi(), termuxToolsApi(), termuxAdminApi(), {\n' +
        '      name: "pockethost-owned-python-projects",\n' +
        '      apply: "serve",\n' +
        '      configureServer(server) {\n' +
        '        server.middlewares.use("/api/v1/python-projects", createPythonProjectHttpApi())\n' +
        '      },\n' +
        '    }],',
    );
}

// Owner-approved UX-F03: exactly one Python menu entry and query-aware active state.
const approvedPythonNavigationEdits = new Map([
  [
    'apps/admin/src/config/navigation.ts',
    [
      '      { title: "Node.js applications", url: "/projects", icon: FolderOpen },\n',
      '      { title: "Node.js applications", url: "/projects", icon: FolderOpen },\n' +
        '      { title: "Python applications", url: "/projects?runtime=python", icon: FolderOpen },\n',
    ],
  ],
  [
    'apps/admin/src/components/nav-main.tsx',
    [
      '  const activePage = (url: string) => location.pathname === url ||\n',
      '  const pythonCatalog = location.pathname === "/projects" && new URLSearchParams(location.search).get("runtime") === "python"\n' +
        '  const activePage = (url: string) => url === "/projects?runtime=python" ? pythonCatalog : url === "/projects" && pythonCatalog ? false : location.pathname === url ||\n',
    ],
  ],
]);

// Owner-approved FR-04D0: exact GitHub route and menu addition, no baseline change.
function approvedGitHubRoute(source) {
  const anchor =
    '  { path: "/local-agent", lazy: page(() => import("@/app/local-agent/page")) },\n';
  if (source.split(anchor).length !== 2) return null;
  return source.replace(
    anchor,
    '  { path: "/github", lazy: page(() => import("@/app/github/page")) },\n' + anchor,
  );
}
function approvedGitHubNavigation(source) {
  const icon = 'Activity, FolderOpen, Globe2,';
  const anchor = '      ...serviceWorkspaces.filter';
  if (source.split(icon).length !== 2 || source.split(anchor).length !== 2) return null;
  return source
    .replace(icon, 'Activity, FolderOpen, GitBranch, Globe2,')
    .replace(anchor, '      { title: "GitHub", url: "/github", icon: GitBranch },\n' + anchor);
}

// Owner 13 December: central Security page, exactly one route and one menu
// item; retire only the superseded project-local token form and action.
const approvedSecurityRemovals = new Set([
  'apps/admin/src/app/projects/node-owner-panel.tsx',
  'apps/admin/src/app/projects/actions/node-owner-actions.ts',
]);
function approvedSecurityRoute(source) {
  if (!source) return null;
  const anchor =
    '  { path: "/local-agent", lazy: page(() => import("@/app/local-agent/page")) },\n';
  if (source.split(anchor).length !== 2) return null;
  return source.replace(
    anchor,
    anchor + '  { path: "/security", lazy: page(() => import("@/app/security/page")) },\n',
  );
}
function approvedSecurityNavigation(source) {
  if (!source) return null;
  const icon = '  Settings, Smartphone, Terminal,';
  const anchor = '      { title: "Settings", url: "/settings/platform", icon: Settings },';
  if (source.split(icon).length !== 2 || source.split(anchor).length !== 2) return null;
  return source
    .replace(icon, '  Settings, ShieldCheck, Smartphone, Terminal,')
    .replace(
      anchor,
      '      { title: "Security", url: "/security", icon: ShieldCheck },\n' + anchor,
    );
}

// Owner-approved 14 December FR-04D2 auth integration. Compare whole files
// against the immutable baseline; neither foundation gains a general exception.
function approvedPanelAuthApp(source) {
  const importAnchor = 'import { initGTM } from "@/utils/analytics"\n';
  const router = '            <RouterProvider router={router} />';
  if (source.split(importAnchor).length !== 2 || source.split(router).length !== 2) return null;
  return source
    .replace(
      importAnchor,
      importAnchor + 'import { PanelAuthGate } from "@/app/security/panel-auth-gate"\n',
    )
    .replace(
      router,
      '            <PanelAuthGate><RouterProvider router={router} /></PanelAuthGate>',
    );
}

function approvedPanelAuthVite(source) {
  if (!source) return null;
  const importAnchor = 'import { defineConfig } from "vite"\n';
  const plugins = 'export default defineConfig({\n  plugins: [react(),';
  const terminal =
    '"/terminal/": { target: "http://127.0.0.1:18798", changeOrigin: true, ws: true },';
  if ([importAnchor, plugins, terminal].some((anchor) => source.split(anchor).length !== 2))
    return null;
  return source
    .replace(
      importAnchor,
      importAnchor + 'import { createPanelAuthPlugin } from "./plugins/panel-auth-api.ts"\n',
    )
    .replace(
      plugins,
      'const panelAuth = createPanelAuthPlugin()\n\nexport default defineConfig({\n  plugins: [panelAuth.plugin, react(),',
    )
    .replace(
      terminal,
      '"/terminal/": { target: "http://127.0.0.1:18798", changeOrigin: true, ws: true, bypass: panelAuth.terminalBypass },',
    );
}

// Owner-approved 14 December: move Platform to Termux, keeping the legacy URL.
// Admit only these exact replacements, not a general navigation exception.
function approvedTermuxWorkspace(source) {
  const platform = '  { label: "Platform", to: "/settings/platform" },\n';
  const backups = '  { label: "Backups", to: "/backups" },\n';
  if ([platform, backups].some((anchor) => source.split(anchor).length !== 2)) return null;
  return source.replace(platform, '').replace(backups, backups + platform);
}

function approvedSettingsLanding(source, file) {
  if (!source) return null;
  const anchor =
    file === 'apps/admin/src/config/navigation.ts'
      ? '{ title: "Settings", url: "/settings/platform", icon: Settings }'
      : '(url === "/settings/platform" && isSettingsWorkspacePath(location.pathname))';
  if (source.split(anchor).length !== 2) return null;
  return source.replace(anchor, anchor.replace('/settings/platform', '/settings/network'));
}

// Owner 15 December: move Runit and process diagnostics into Termux, retaining old URLs.
// Each change is an exact replacement over a previously admitted full file.
const diagnosticsNavigationEdits = {
  "navigation": [["Activity, FolderOpen, GitBranch, Globe2,","FolderOpen, GitBranch, Globe2,"],["      { title: \"Monitoring\", url: \"/observability\", icon: Activity },\n",""],["{ title: \"Services\", url: \"/services/runit\", icon: ListTree }","{ title: \"Services\", url: \"/services/cloudflare\", icon: ListTree }"]],
  "workspace": [["  { label: \"Platform\", to: \"/settings/platform\" },\n","  { label: \"Platform\", to: \"/settings/platform\" },\n  { label: \"Diagnostics\", to: \"/termux/diagnostics\" },\n"],["return termuxWorkspaceItems.some(item => item.to === path)","return path === \"/termux/diagnostics/processes\" || termuxWorkspaceItems.some(item => item.to === path)"]],
  "routes": [["  { path: \"/observability\", lazy: page(() => import(\"@/app/observability/page\")) },","  { path: \"/observability\", element: <Navigate to=\"/termux/diagnostics/processes\" replace /> },\n  { path: \"/termux/diagnostics/processes\", lazy: page(() => import(\"@/app/observability/page\")) },"],["  { path: \"/services/runit\", lazy: page(() => import(\"@/app/services/runit-page\")) },","  { path: \"/services/runit\", element: <Navigate to=\"/termux/diagnostics\" replace /> },\n  { path: \"/termux/diagnostics\", lazy: page(() => import(\"@/app/services/runit-page\")) },"],["{ path: \"/services/health\", element: <Navigate to=\"/services/runit\" replace /> }","{ path: \"/services/health\", element: <Navigate to=\"/termux/diagnostics\" replace /> }"]],
  "active": [["(url === \"/services/runit\" && diagnosticServices.some(item => item.url === location.pathname))","(url === \"/services/cloudflare\" && diagnosticServices.some(item => item.url === location.pathname))"]],
};
function approvedDiagnosticsNavigation(source, kind) {
  if (!source) return null;
  for (const [anchor, replacement] of diagnosticsNavigationEdits[kind]) {
    if (source.split(anchor).length !== 2) return null;
    source = source.replace(anchor, replacement);
  }
  return source;
}

export function uxPathPolicy(file, status) {
  if (file === 'package.json' || file === 'package-lock.json' || file.startsWith('src/ui/'))
    return 'frozen dependency or shared UI';
  if (!file.startsWith('apps/admin/')) return null;
  if (file.startsWith('apps/admin/tests/') || plugin.test(file)) return null;
  if (approvedSecurityRemovals.has(file))
    return status === 'D' ? null : 'Superseded project-local Security path may only be removed';
  if (approvedDemoRemovals.has(file))
    return status === 'D' ? null : 'Demo path may only be removed';
  if (approvedDemoConfigEdits.has(file))
    return status === 'M' ? null : 'Demo registration may only be removed';
  if (approvedPythonNavigationEdits.has(file) || file === 'apps/admin/src/config/management-workspaces.ts')
    return status === 'M' ? null : 'Navigation may only be modified exactly';
  if (file === 'apps/admin/src/App.tsx')
    return status === 'M' ? null : 'Panel auth app integration may only be modified exactly';
  if (approvedSharedPaths.has(file))
    return approvedSharedPaths.get(file) === status ? null : 'shared path status not approved';
  if (!feature.test(file)) return 'frozen admin foundation, asset or stylesheet';
  if (!['A', 'M'].includes(status)) return 'feature deletion, rename or type change';
  return null;
}

// Count exact occurrences of risky constructs. An accepted legacy occurrence
// may remain; it cannot be altered or multiplied by a feature change.
export function uxSourceSignals(file, source) {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  if (ast.parseDiagnostics.length) throw Error('Cannot parse UX source: ' + file);
  const signals = new Map();
  function add(kind, detail) {
    const key = kind + ': ' + detail;
    signals.set(key, (signals.get(key) ?? 0) + 1);
  }
  const riskyTag = /^(?:style|link|iframe|object|embed|script)$/i;
  const riskyProperty =
    /^(?:style|cssText|adoptedStyleSheets|insertRule|replaceSync|innerHTML|outerHTML|insertAdjacentHTML)$/;
  const cssImport =
    /(?:\.(?:css|scss|sass|less|styl)(?:[?#].*)?$|^https?:\/\/|^(?:styled-components|@emotion\/|@mui\/|antd(?:\/|$)|@chakra-ui\/))/i;
  function visit(node) {
    if (ts.isJsxAttribute(node)) {
      const name = node.name.getText(ast);
      if (['style', 'dangerouslySetInnerHTML'].includes(name))
        add('inline style or raw HTML', node.getText(ast));
      if (
        name === 'className' &&
        node.initializer &&
        ts.isJsxExpression(node.initializer) &&
        node.initializer.expression &&
        ts.isTemplateExpression(node.initializer.expression)
      )
        add('computed class template', node.initializer.expression.getText(ast));
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      if (riskyTag.test(node.tagName.getText(ast)))
        add('embedded markup or stylesheet', node.getText(ast));
    }
    if (ts.isPropertyAssignment(node) && node.name.getText(ast).replace(/['"]/g, '') === 'style')
      add('style object', node.getText(ast));
    if (ts.isPropertyAccessExpression(node) && riskyProperty.test(node.name.text))
      add('DOM styling or markup access', node.getText(ast));
    if (
      ts.isElementAccessExpression(node) &&
      node.argumentExpression &&
      ts.isStringLiteralLike(node.argumentExpression) &&
      riskyProperty.test(node.argumentExpression.text)
    )
      add('DOM styling or markup access', node.getText(ast));
    if (ts.isCallExpression(node)) {
      const method = node.expression.getText(ast).split('.').at(-1);
      const arg = node.arguments[0];
      if (
        arg &&
        ts.isStringLiteralLike(arg) &&
        ((method === 'createElement' && riskyTag.test(arg.text)) ||
          (method === 'setAttribute' && /^(?:style|class)$/i.test(arg.text)) ||
          ((method === 'require' || node.expression.kind === ts.SyntaxKind.ImportKeyword) &&
            cssImport.test(arg.text)))
      )
        add('runtime style or markup injection', node.getText(ast));
    }
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteralLike(node.moduleSpecifier) &&
      cssImport.test(node.moduleSpecifier.text)
    )
      add('stylesheet or foreign UI import', node.moduleSpecifier.text);
    if (
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      for (const token of node.text.split(/\s+/)) {
        const classContext =
          ts.isJsxAttribute(node.parent) && node.parent.name.getText(ast) === 'className';
        if (
          (/(?:^|:)![-\w]|[-\w\])%]!$/.test(token) &&
            (classContext || token.includes('-') || token.includes(':'))) ||
          /(?:^|:)-?[a-z][\w-]*-\[|(?:^|:)\[[^\s]+\]:/.test(token) ||
          /(?:^|:)-?[a-z][\w-]*-\(--/.test(token)
        )
          add('custom Tailwind override', token);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return signals;
}

export function inspectUxChanges(changes, readBefore, readAfter) {
  const errors = [];
  for (const { file, status } of changes) {
    const reason = uxPathPolicy(file, status);
    if (reason) {
      errors.push(file + ': ' + reason);
      continue;
    }
    if (approvedDemoRemovals.has(file) || approvedSecurityRemovals.has(file)) continue;
    if (file === 'apps/admin/src/App.tsx') {
      const expected = approvedPanelAuthApp(readBefore(file));
      if (!expected || readAfter(file) !== expected)
        errors.push(file + ': unrelated change outside the approved panel auth integration');
      continue;
    }
    if (approvedDemoConfigEdits.has(file)) {
      let expected = readBefore(file);
      for (const fragment of approvedDemoConfigEdits.get(file)) {
        if (expected.split(fragment).length !== 2) {
          errors.push(file + ': Demo registration not uniquely present in accepted baseline');
          break;
        }
        expected = expected.replace(fragment, '');
      }
      const actual = readAfter(file);
      const pythonRegistration =
        file === 'apps/admin/vite.config.ts' ? approvedPythonRegistration(expected) : null;
      const githubRoute =
        file === 'apps/admin/src/config/routes.tsx' ? approvedGitHubRoute(expected) : null;
      const securityRoute = approvedSecurityRoute(githubRoute);
      const diagnosticsRoute = approvedDiagnosticsNavigation(securityRoute, "routes");
      const panelAuthVite = approvedPanelAuthVite(pythonRegistration);
      const privateTerminalVite = panelAuthVite?.replace(
        'target: "http://127.0.0.1:18798", changeOrigin: true, ws: true, bypass: panelAuth.terminalBypass',
        'target: panelAuth.terminalTarget, changeOrigin: true, ws: true, bypass: panelAuth.terminalBypass',
      );
      if (
        actual !== expected &&
        actual !== pythonRegistration &&
        actual !== githubRoute &&
        actual !== securityRoute &&
        actual !== diagnosticsRoute &&
        actual !== panelAuthVite &&
        actual !== privateTerminalVite
      )
        errors.push(file + ': unrelated change outside the approved config edits');
      continue;
    }
    if (file === 'apps/admin/src/config/management-workspaces.ts') {
      const expected = approvedTermuxWorkspace(readBefore(file));
      const diagnostics = approvedDiagnosticsNavigation(expected, "workspace");
      // Owner 15 December: flatten Runit/Processes into the same Termux bar.
      // Keep exactly the two existing route URLs; no general navigation exemption.
      const flat = diagnostics &&
        diagnostics.split("  { label: \"Diagnostics\", to: \"/termux/diagnostics\" },\n").length === 2 &&
        diagnostics.split("return path === \"/termux/diagnostics/processes\" || termuxWorkspaceItems.some(item => item.to === path)").length === 2
        ? diagnostics.replace("  { label: \"Diagnostics\", to: \"/termux/diagnostics\" },\n", "  { label: \"Runit\", to: \"/termux/diagnostics\" },\n  { label: \"Processes\", to: \"/termux/diagnostics/processes\" },\n")
          .replace("return path === \"/termux/diagnostics/processes\" || termuxWorkspaceItems.some(item => item.to === path)", "return termuxWorkspaceItems.some(item => item.to === path)")
        : null;
      if (!expected || (readAfter(file) !== expected && readAfter(file) !== diagnostics && readAfter(file) !== flat))
        errors.push(file + ': unrelated change outside the approved Termux workspace move');
      continue;
    }
    if (approvedPythonNavigationEdits.has(file)) {
      const [anchor, replacement] = approvedPythonNavigationEdits.get(file);
      const before = readBefore(file);
      const expected = before.replace(anchor, replacement);
      const githubNavigation =
        file === 'apps/admin/src/config/navigation.ts' ? approvedGitHubNavigation(expected) : null;
      const actual = readAfter(file);
      const securityNavigation = approvedSecurityNavigation(githubNavigation);
      const settingsLanding = approvedSettingsLanding(
        file === 'apps/admin/src/config/navigation.ts' ? securityNavigation : expected,
        file,
      );
      const diagnostics = approvedDiagnosticsNavigation(settingsLanding, file.endsWith("navigation.ts") ? "navigation" : "active");
      if (
        before.split(anchor).length !== 2 ||
        (actual !== expected &&
          actual !== githubNavigation &&
          actual !== securityNavigation &&
          actual !== settingsLanding &&
          actual !== diagnostics)
      )
        errors.push(file + ': unrelated change outside the approved navigation edits');
      continue;
    }
    if (plugin.test(file)) {
      if (status === 'D') continue;
      const previous = status === 'A' ? '' : readBefore(file);
      const next = readAfter(file);
      // Backend plugins may add API middleware, not frontend transformation hooks.
      const hooks = /\b(?:transformIndexHtml|handleHotUpdate|hotUpdate)\b/g;
      if ([...next.matchAll(hooks)].length > [...previous.matchAll(hooks)].length)
        errors.push(file + ': new Vite frontend transformation hook');
      continue;
    }
    if (!feature.test(file) && !approvedSharedPaths.has(file)) continue;
    const before = status === 'A' ? new Map() : uxSourceSignals(file, readBefore(file));
    const after = uxSourceSignals(file, readAfter(file));
    for (const [signal, count] of after) {
      if (count > (before.get(signal) ?? 0)) errors.push(file + ': ' + signal.slice(0, 180));
    }
  }
  return errors;
}

// Preserve existing disclosures outside the owner-reported Dependencies & build scope.
// The immutable UX baseline and all other UX-LOCK checks remain unchanged.
const DISCLOSURE_BASELINE = 'ae069204ff7cb7c3a5214f17be8988285972d939';
const buildDisclosureFiles = new Set([
  'apps/admin/src/app/projects/views/node-build-view.tsx',
  'apps/admin/src/app/projects/views/node-requirements-view.tsx',
]);
const disclosurePrimitives = new Set([
  'apps/admin/src/components/ui/accordion.tsx',
  'apps/admin/src/components/ui/collapsible.tsx',
]);
const existingDisclosureUses = new Map([
  [
    'apps/admin/src/components/nav-main.tsx',
    [
      'import @/components/ui/collapsible',
      'tag Collapsible',
      'tag CollapsibleTrigger',
      'tag CollapsibleContent',
    ],
  ],
  [
    'apps/admin/src/components/theme-customizer/theme-tab.tsx',
    [
      'import @/components/ui/accordion',
      'tag Accordion',
      'tag AccordionItem',
      'tag AccordionTrigger',
      'tag AccordionContent',
    ],
  ],
]);

function scanContentDisclosures(file, source) {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  if (ast.parseDiagnostics.length) throw Error('Cannot parse disclosure source: ' + file);
  const errors = [];
  const allowed = [...(existingDisclosureUses.get(file) ?? [])];
  const framework = /^(?:Accordion|Collapsible)/;
  const disclosureModule = /(?:^|\/)(?:accordion|collapsible)(?:\.[jt]sx?)?$/i;
  function record(signal, node, native = false) {
    if (!native && disclosurePrimitives.has(file)) return;
    const index = native ? -1 : allowed.indexOf(signal);
    if (index >= 0) {
      allowed.splice(index, 1);
      return;
    }
    const line = ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1;
    let owner = '';
    for (let parent = node.parent; parent; parent = parent.parent) {
      if (ts.isFunctionDeclaration(parent) && parent.name) {
        owner = parent.name.text;
        break;
      }
    }
    const strict =
      buildDisclosureFiles.has(file) ||
      (file === 'apps/admin/src/app/projects/node-runtime-details.tsx' &&
        owner === 'NodeDependencyInventory');
    errors.push({
      key: JSON.stringify([owner, signal, node.getText(ast)]),
      strict,
      message: file + ':' + line + ': forbidden content disclosure ' + signal,
    });
  }
  function visit(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(ast);
      if (/^(?:details|summary)$/i.test(tag)) record('tag ' + tag, node, true);
      else if (framework.test(tag)) record('tag ' + tag, node);
    }
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteralLike(node.moduleSpecifier) &&
      disclosureModule.test(node.moduleSpecifier.text)
    )
      record('import ' + node.moduleSpecifier.text, node);
    if (
      ts.isImportSpecifier(node) &&
      framework.test((node.propertyName ?? node.name).text) &&
      !disclosureModule.test(node.parent.parent.parent.moduleSpecifier?.text ?? '')
    )
      record('named import ' + (node.propertyName ?? node.name).text, node);
    if (ts.isCallExpression(node)) {
      const method = node.expression.getText(ast).split('.').at(-1);
      const arg = node.arguments[0];
      if (arg && ts.isStringLiteralLike(arg)) {
        if (method === 'createElement' && /^(?:details|summary)$/i.test(arg.text))
          record('createElement ' + arg.text, node, true);
        if (
          (method === 'require' || node.expression.kind === ts.SyntaxKind.ImportKeyword) &&
          disclosureModule.test(arg.text)
        )
          record('import ' + arg.text, node);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return errors;
}

export function contentDisclosureViolations(file, source, legacySource = '') {
  const legacy = new Map();
  for (const signal of scanContentDisclosures(file, legacySource)) {
    if (!signal.strict) legacy.set(signal.key, (legacy.get(signal.key) ?? 0) + 1);
  }
  const errors = [];
  for (const signal of scanContentDisclosures(file, source)) {
    const count = legacy.get(signal.key) ?? 0;
    if (!signal.strict && count > 0) legacy.set(signal.key, count - 1);
    else errors.push(signal.message);
  }
  return errors;
}

function checkTargetContentDisclosures(root, target) {
  git(root, ['merge-base', '--is-ancestor', DISCLOSURE_BASELINE, target]);
  const pattern = '<[[:space:]]*(details|summary)|[Aa]ccordion|[Cc]ollapsible|createElement';
  const matches = spawnSync(
    'git',
    ['grep', '-l', '-z', '-E', pattern, target, '--', 'apps/admin/src', 'src/ui'],
    { cwd: root, encoding: 'utf8', timeout: 20000, maxBuffer: 8 * 1024 * 1024 },
  );
  if (matches.error || ![0, 1].includes(matches.status))
    throw Error('UX-LOCK disclosure inventory failed');
  const errors = [];
  for (const entry of matches.stdout.split('\0').filter(Boolean)) {
    if (!entry.startsWith(target + ':')) throw Error('UX-LOCK invalid disclosure path');
    const file = entry.slice(target.length + 1);
    if (!/\.[jt]sx?$/.test(file)) continue;
    const legacy = git(root, ['ls-tree', '-z', DISCLOSURE_BASELINE, '--', file]);
    errors.push(
      ...contentDisclosureViolations(
        file,
        git(root, ['show', target + ':' + file]),
        legacy ? git(root, ['show', DISCLOSURE_BASELINE + ':' + file]) : '',
      ),
    );
  }
  return errors;
}

function git(root, args) {
  const out = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    timeout: 20000,
    maxBuffer: 8 * 1024 * 1024,
  });
  if (out.error || out.status !== 0) throw Error('UX-LOCK Git read failed: ' + args[0]);
  return out.stdout;
}

export function assertUxLock(root, target) {
  if (!sha.test(target ?? '')) throw Error('UX-LOCK requires an exact target SHA');
  git(root, ['merge-base', '--is-ancestor', UX_BASELINE, target]);
  const fields = git(root, [
    'diff',
    '--name-status',
    '--no-renames',
    '-z',
    UX_BASELINE,
    target,
    '--',
    'apps/admin',
    'src/ui',
    'package.json',
    'package-lock.json',
  ]).split('\0');
  if (fields.pop() !== '' || fields.length % 2 !== 0)
    throw Error('UX-LOCK invalid Git change inventory');
  const changes = [];
  for (let i = 0; i < fields.length; i += 2) {
    const [status, file] = fields.slice(i, i + 2);
    if (!/^[ACDMRTUXB]$/.test(status) || !file) throw Error('UX-LOCK unknown Git change');
    changes.push({ status, file });
  }
  const errors = inspectUxChanges(
    changes,
    (file) => git(root, ['show', UX_BASELINE + ':' + file]),
    (file) => {
      const entry = git(root, ['ls-tree', '-z', target, '--', file]);
      if (!/^100(?:644|755) blob [0-9a-f]{40}\t/.test(entry))
        throw Error('UX-LOCK refuses non-regular feature file: ' + file);
      return git(root, ['show', target + ':' + file]);
    },
  );
  errors.push(...checkTargetContentDisclosures(root, target));
  if (errors.length) throw Error('UX-LOCK HOLD: ' + errors.slice(0, 12).join('; '));
  return { status: 'PASS', baseline: UX_BASELINE, target, checkedPaths: changes.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
    const target = process.argv[2] ?? git(root, ['rev-parse', 'HEAD']).trim();
    console.log(JSON.stringify(assertUxLock(root, target)));
  } catch (error) {
    console.error(String(error.message));
    process.exitCode = 2;
  }
}
