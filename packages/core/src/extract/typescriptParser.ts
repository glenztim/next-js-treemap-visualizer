// The Parser implementation on the TypeScript compiler API. It only builds a syntax tree
// (createSourceFile): no type checking, so it needs no tsconfig and no node_modules.
import ts from 'typescript';
import { countNonBlankLines } from './countLines.js';
import { findBindings } from './detect/bindings.js';
import { findComponents } from './detect/components.js';
import { findDirective } from './detect/directives.js';
import { findExports, findImports, findReexports } from './detect/imports.js';
import type { Parser } from './Parser.js';

export function createTypeScriptParser(): Parser {
  return {
    parse(file, text) {
      // setParentNodes (the `true`) lets nodes answer getText() and getStart().
      const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file));
      const exports = findExports(source);
      const directive = findDirective(source);
      const { aliases, members } = findBindings(source);
      return {
        loc: countNonBlankLines(text),
        ...(directive && { directive }),
        imports: findImports(source),
        exports,
        reexports: findReexports(source),
        aliases,
        members,
        components: findComponents(source, exports, aliases),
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
