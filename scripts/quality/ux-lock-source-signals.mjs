import ts from 'typescript';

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
