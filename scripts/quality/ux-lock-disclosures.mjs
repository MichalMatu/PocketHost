import { spawnSync } from 'node:child_process';
import ts from 'typescript';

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

export function checkTargetContentDisclosures(root, target, git, reader, baseline = DISCLOSURE_BASELINE) {
  git(root, ['merge-base', '--is-ancestor', baseline, target]);
  const pattern = '<[[:space:]]*(details|summary)|[Aa]ccordion|[Cc]ollapsible|createElement';
  const matches = spawnSync(
    'git',
    ['grep', '-l', '-z', '-E', pattern, target, '--', 'apps/admin/src', 'src/ui'],
    { cwd: root, encoding: 'utf8', timeout: 20000, maxBuffer: 8 * 1024 * 1024 },
  );
  if (matches.error || ![0, 1].includes(matches.status))
    throw Error('UX-LOCK disclosure inventory failed');
  const errors = [];
  const files = matches.stdout
    .split('\0')
    .filter(Boolean)
    .map((entry) => {
      if (!entry.startsWith(target + ':')) throw Error('UX-LOCK invalid disclosure path');
      return entry.slice(target.length + 1);
    })
    .filter((file) => /\.[jt]sx?$/.test(file));
  reader?.prefetch(target, files);
  reader?.prefetch(baseline, files);
  for (const file of files) {
    const legacy = reader
      ? reader.hasPath(baseline, file)
      : git(root, ['ls-tree', '-z', baseline, '--', file]);
    const read = (revision) =>
      reader ? reader.read(revision, file) : git(root, ['show', revision + ':' + file]);
    errors.push(
      ...contentDisclosureViolations(file, read(target), legacy ? read(baseline) : ''),
    );
  }
  return errors;
}
