import ts from 'typescript';
import type { ExportFact, ImportFact } from '../Parser.js';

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
    if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
      for (const element of clause.namedBindings.elements) {
        if (!element.isTypeOnly) {
          const imported = (element.propertyName ?? element.name).text;
          imports.push({ local: element.name.text, imported, specifier });
        }
      }
    }
  }
  return imports;
}

/**
 * Exports of declarations in this file. Re-exports (`export … from`) are not followed yet.
 */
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
