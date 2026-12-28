import ts from 'typescript';
import { countNonBlankLines } from '../countLines.js';
import type { AliasFact, ComponentFact, ExportFact, JsxUse } from '../Parser.js';
import { isFunctionValue, partAssignment, unwrap } from './bindings.js';

interface Candidate {
  name: string;
  /** What the line range covers (the whole statement, including `export const`). */
  statement: ts.Node;
  fn: ts.FunctionLikeDeclaration;
}

/**
 * Top-level functions that are components: the default export and any function with a capitalized
 * name, if it contains JSX or sits in a .tsx/.jsx file. JSX is not required there, because a layout
 * may only `return children` and shadcn's Badge returns `useRender(…)`. `memo` and `forwardRef`
 * are looked through; classes are not detected yet.
 */
export function findComponents(source: ts.SourceFile, exports: ExportFact[], aliases: AliasFact[]): ComponentFact[] {
  let defaultName = exports.find((e) => e.exported === 'default')?.local;
  // `export default memo(page)` makes `page` the default, whatever its name looks like.
  defaultName = aliases.find((a) => a.name === defaultName)?.target ?? defaultName;
  const isJsxFile = /\.[jt]sx$/.test(source.fileName);
  const lines = source.text.split('\n');
  const lineAt = (position: number) => source.getLineAndCharacterOfPosition(position).line + 1;

  const components: ComponentFact[] = [];
  for (const { name, statement, fn } of candidates(source)) {
    const body = inspect(source, fn, lineAt);
    const isNamedLikeOne = name === defaultName || /^[A-Z]/.test(name);
    if (!isNamedLikeOne || !(body.hasJsx || isJsxFile)) {
      continue;
    }
    const startLine = lineAt(statement.getStart(source));
    const endLine = lineAt(statement.getEnd());
    components.push({
      name,
      startLine,
      endLine,
      metrics: {
        loc: countNonBlankLines(lines.slice(startLine - 1, endLine).join('\n')),
        functions: body.functions,
        hooks: body.hooks,
        props: countProps(fn),
      },
      jsx: body.jsx,
    });
  }
  return components;
}

function candidates(source: ts.SourceFile): Candidate[] {
  const found: Candidate[] = [];
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.body) {
      found.push({ name: statement.name?.text ?? 'default', statement, fn: statement });
    } else if (ts.isVariableStatement(statement)) {
      for (const { name, initializer } of statement.declarationList.declarations) {
        const value = initializer && unwrap(initializer);
        if (ts.isIdentifier(name) && value && isFunctionValue(value)) {
          found.push({ name: name.text, statement, fn: value });
        }
      }
    } else if (ts.isExportAssignment(statement)) {
      const value = unwrap(statement.expression);
      if (isFunctionValue(value)) {
        found.push({ name: 'default', statement, fn: value });
      }
    } else {
      const part = partAssignment(statement);
      if (part && isFunctionValue(part.value)) {
        found.push({ name: `${part.owner}.${part.name}`, statement, fn: part.value });
      }
    }
  }
  return found;
}

/** One walk over a component: the JSX tags it uses, and its function and hook counts. */
function inspect(source: ts.SourceFile, fn: ts.Node, lineAt: (position: number) => number) {
  const result = { hasJsx: false, functions: 0, hooks: 0, jsx: [] as JsxUse[] };
  /** Index in `result.jsx` of the component tag whose element the walk is currently inside. */
  let enclosing: number | undefined;

  function visit(node: ts.Node): void {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node)) {
      result.hasJsx = true;
    }
    // Recorded on the whole element (not on its opening tag) so that everything below it, children
    // and props alike, can see it as the enclosing tag.
    const outer = enclosing;
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const opening = ts.isJsxElement(node) ? node.openingElement : node;
      const tag = opening.tagName.getText(source);
      // JSX treats `<div>` as a DOM element and `<Foo>` or `<a.B>` as a value in scope.
      if (/^[A-Z]/.test(tag) || tag.includes('.')) {
        result.jsx.push({
          tag,
          line: lineAt(opening.getStart(source)),
          ...(outer !== undefined && { parent: outer }),
        });
        enclosing = result.jsx.length - 1;
      }
    }
    if (ts.isFunctionLike(node) && !ts.isTypeNode(node)) {
      result.functions++;
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const name = ts.isPropertyAccessExpression(callee) ? callee.name.text : callee.getText(source);
      if (/^use[A-Z]/.test(name)) {
        result.hooks++;
      }
    }
    ts.forEachChild(node, visit);
    enclosing = outer;
  }

  // Start at the children, so the component does not count itself as a nested function.
  ts.forEachChild(fn, visit);
  return result;
}

/** Destructured props: `({ title, children }: Props)` → 2. */
function countProps(fn: ts.FunctionLikeDeclaration): number {
  const first = fn.parameters[0]?.name;
  return first && ts.isObjectBindingPattern(first) ? first.elements.length : 0;
}
