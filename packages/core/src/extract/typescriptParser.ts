// The Parser implementation on the TypeScript compiler API. It only builds a syntax tree
// (createSourceFile): no type checking, so it needs no tsconfig and no node_modules.
import ts from 'typescript';
import { countNonBlankLines } from './countLines.js';
import { findComponents } from './detect/components.js';
import { findExports, findImports } from './detect/imports.js';
import type { Parser } from './Parser.js';

export function createTypeScriptParser(): Parser {
  return {
    parse(file, text) {
      // setParentNodes (the `true`) lets nodes answer getText() and getStart().
      const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file));
      const exports = findExports(source);
      return {
        loc: countNonBlankLines(text),
        imports: findImports(source),
        exports,
        components: findComponents(source, exports),
      };
    },
  };
}

function scriptKind(file: string): ts.ScriptKind {
  if (file.endsWith('.tsx')) {
    return ts.ScriptKind.TSX;
  }
  // Next.js allows JSX in plain .js files.
  return /\.[cm]?ts$/.test(file) ? ts.ScriptKind.TS : ts.ScriptKind.JSX;
}
