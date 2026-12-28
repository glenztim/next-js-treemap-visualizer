import ts from 'typescript';
import type { FileFacts } from '../Parser.js';

/**
 * The file's "use client" or "use server". It only counts among the string statements at the very
 * top; comments may come before it. A "use server" inside a function is not a file directive.
 */
export function findDirective(source: ts.SourceFile): FileFacts['directive'] {
  for (const statement of source.statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) {
      return undefined;
    }
    const { text } = statement.expression;
    if (text === 'use client' || text === 'use server') {
      return text;
    }
  }
  return undefined;
}
