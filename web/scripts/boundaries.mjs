import { posix } from 'node:path';
import ts from 'typescript';

function layerOf(path) {
  const [first, second] = path.split('/');
  if (first === 'features') {
    return { layer: 'features', feature: second };
  }
  if (first === 'shared') {
    return { layer: 'shared' };
  }
  return { layer: 'app' };
}

function importsOf(path, source) {
  const found = [];
  const visit = (node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      found.push(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      found.push(node.arguments[0].text);
    } else if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteral(node.argument.literal)
    ) {
      found.push(node.argument.literal.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true));
  return found;
}

function targetOf(fromPath, specifier) {
  if (specifier.startsWith('@/')) {
    return posix.normalize(specifier.slice(2));
  }
  if (specifier.startsWith('.')) {
    return posix.join(posix.dirname(fromPath), specifier);
  }
  return null;
}

function allowed(from, to) {
  if (from.layer === 'app') {
    return true;
  }
  if (to.layer === 'shared') {
    return true;
  }
  return from.layer === 'features' && to.feature === from.feature;
}

export function findViolations(files) {
  return files.flatMap(({ path, source }) =>
    importsOf(path, source)
      .filter((specifier) => {
        const target = targetOf(path, specifier);
        if (target === null || target.startsWith('..')) {
          return false;
        }
        return !allowed(layerOf(path), layerOf(target));
      })
      .map((specifier) => `${path} must not import ${specifier}`),
  );
}
