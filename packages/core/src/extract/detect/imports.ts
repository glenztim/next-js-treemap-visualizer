import ts from 'typescript';
import type { ExportFact, ImportFact, ReexportFact } from '../Parser.js';

/** Value imports only: `import type` disappears at build time, so it can never be rendered. */
export function findImports(source: ts.SourceFile): ImportFact[] {
  const imports: ImportFact[] = [];
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
      continue;
    }
    const clause = statement.importClause;
    if (!clause || clause.isTypeOnly) {
      continue;
    }
    const specifier = statement.moduleSpecifier.text;
    if (clause.name) {
      imports.push({ local: clause.name.text, imported: 'default', specifier });
    }
    if (clause.namedBindings && ts.isNamespaceImport(clause.namedBindings)) {
      imports.push({ local: clause.namedBindings.name.text, imported: '*', specifier });
    } else if (clause.namedBindings) {
      for (const element of clause.namedBindings.elements) {
        if (!element.isTypeOnly) {
          const imported = (element.propertyName ?? element.name).text;
          imports.push({ local: element.name.text, imported, specifier });
        }
      }
    }
  }
  return [...imports, ...findDynamicImports(source, imports)];
}

/**
 * `const MapView = dynamic(() => import('./map-view'))` from next/dynamic brings in a component just
 * as an import statement does, so it is recorded as one. Only top-level constants are read, which is
 * where Next.js wants the call.
 */
function findDynamicImports(source: ts.SourceFile, imports: ImportFact[]): ImportFact[] {
  const dynamic = imports.find((i) => i.specifier === 'next/dynamic' && i.imported === 'default')?.local;
  const found: ImportFact[] = [];
  const add = (local: string, value: ts.Expression) => {
    if (ts.isCallExpression(value) && value.expression.getText(source) === dynamic) {
      const loaded = loadedBy(value.arguments[0]);
      if (loaded) {
        found.push({ local, ...loaded });
      }
    }
  };
  for (const statement of source.statements) {
    if (!dynamic) {
      break;
    }
    if (ts.isVariableStatement(statement)) {
      for (const { name, initializer } of statement.declarationList.declarations) {
        if (ts.isIdentifier(name) && initializer) {
          add(name.text, initializer);
        }
      }
    } else if (ts.isExportAssignment(statement)) {
      // A wrapper file: `export default dynamic(…)`.
      add('default', statement.expression);
    }
  }
  return found;
}

/** What a loader like `() => import('./x').then((m) => m.Foo)` loads. */
function loadedBy(loader: ts.Expression | undefined): Omit<ImportFact, 'local'> | undefined {
  let value = loader && returnedBy(loader);
  let then: ts.Expression | undefined;
  if (
    value &&
    ts.isCallExpression(value) &&
    ts.isPropertyAccessExpression(value.expression) &&
    value.expression.name.text === 'then'
  ) {
    then = value.arguments[0];
    value = value.expression.expression;
  }
  if (!value || !ts.isCallExpression(value) || value.expression.kind !== ts.SyntaxKind.ImportKeyword) {
    return undefined;
  }
  const specifier = value.arguments[0];
  if (!specifier || !ts.isStringLiteralLike(specifier)) {
    return undefined;
  }
  const imported = then ? pickedBy(then) : 'default';
  return { specifier: specifier.text, ...(imported !== undefined && { imported }) };
}

/** The export a `.then` callback picks: `m.Foo`, `({ default: m.Foo })` or `({ Foo }) => Foo`. */
function pickedBy(callback: ts.Expression): string | undefined {
  let value = returnedBy(callback);
  if (value && ts.isObjectLiteralExpression(value)) {
    const property = value.properties.find(
      (p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && p.name.getText() === 'default',
    );
    value = property?.initializer;
  }
  if (value && ts.isPropertyAccessExpression(value)) {
    return value.name.text;
  }
  const parameter = ts.isArrowFunction(callback) ? callback.parameters[0]?.name : undefined;
  if (value && ts.isIdentifier(value) && parameter && ts.isObjectBindingPattern(parameter)) {
    const result = value.text;
    const element = parameter.elements.find((e) => e.name.getText() === result);
    return element && (element.propertyName ?? element.name).getText();
  }
  return undefined;
}

/** What a function expression returns, without parentheses or `await` around it. */
function returnedBy(fn: ts.Expression): ts.Expression | undefined {
  if (!ts.isArrowFunction(fn) && !ts.isFunctionExpression(fn)) {
    return undefined;
  }
  let value = ts.isBlock(fn.body) ? fn.body.statements.find(ts.isReturnStatement)?.expression : fn.body;
  while (value && (ts.isParenthesizedExpression(value) || ts.isAwaitExpression(value))) {
    value = value.expression;
  }
  return value;
}

/** `export … from`, without type-only ones. */
export function findReexports(source: ts.SourceFile): ReexportFact[] {
  const reexports: ReexportFact[] = [];
  for (const statement of source.statements) {
    if (!ts.isExportDeclaration(statement) || statement.isTypeOnly) {
      continue;
    }
    const { moduleSpecifier, exportClause } = statement;
    if (!moduleSpecifier || !ts.isStringLiteral(moduleSpecifier)) {
      continue;
    }
    const specifier = moduleSpecifier.text;
    if (!exportClause) {
      reexports.push({ specifier });
    } else if (ts.isNamespaceExport(exportClause)) {
      reexports.push({ exported: exportClause.name.text, imported: '*', specifier });
    } else {
      for (const element of exportClause.elements) {
        if (!element.isTypeOnly) {
          const imported = (element.propertyName ?? element.name).text;
          reexports.push({ exported: element.name.text, imported, specifier });
        }
      }
    }
  }
  return reexports;
}

/** Exports of names that exist in this file. `export … from` is findReexports(). */
export function findExports(source: ts.SourceFile): ExportFact[] {
  const exports: ExportFact[] = [];
  const add = (exported: string, local: string) => exports.push({ exported, local });

  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement)) {
      const flags = ts.getCombinedModifierFlags(statement);
      if (flags & ts.ModifierFlags.Export) {
        const local = statement.name?.text ?? 'default';
        add(flags & ts.ModifierFlags.Default ? 'default' : local, local);
      }
    } else if (ts.isVariableStatement(statement)) {
      if (statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) {
        for (const { name } of statement.declarationList.declarations) {
          if (ts.isIdentifier(name)) {
            add(name.text, name.text);
          }
        }
      }
    } else if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
      // `export default Page;` or `export default () => <div />;`
      add('default', ts.isIdentifier(statement.expression) ? statement.expression.text : 'default');
    } else if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier && !statement.isTypeOnly) {
      // `export { Button, buttonVariants };`
      if (statement.exportClause && ts.isNamedExports(statement.exportClause)) {
        for (const element of statement.exportClause.elements) {
          add(element.name.text, (element.propertyName ?? element.name).text);
        }
      }
    }
  }
  return exports;
}
