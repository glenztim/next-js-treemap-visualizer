import ts from 'typescript';
import type { AliasFact, MemberFact } from '../Parser.js';

const WRAPPERS = new Set(['memo', 'forwardRef', 'React.memo', 'React.forwardRef']);

/** What is inside `memo(…)`, `forwardRef(…)`, parentheses and type assertions. */
export function unwrap(node: ts.Expression): ts.Expression {
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
    return unwrap(node.expression);
  }
  if (ts.isCallExpression(node) && WRAPPERS.has(node.expression.getText())) {
    const [wrapped] = node.arguments;
    return wrapped ? unwrap(wrapped) : node;
  }
  return node;
}

export function isFunctionValue(node: ts.Expression): node is ts.ArrowFunction | ts.FunctionExpression {
  return ts.isArrowFunction(node) || ts.isFunctionExpression(node);
}

/** `Card.Header = …` at the top level of a file. */
export function partAssignment(statement: ts.Statement) {
  if (!ts.isExpressionStatement(statement) || !ts.isBinaryExpression(statement.expression)) {
    return undefined;
  }
  const { left, operatorToken, right } = statement.expression;
  if (
    operatorToken.kind !== ts.SyntaxKind.EqualsToken ||
    !ts.isPropertyAccessExpression(left) ||
    !ts.isIdentifier(left.expression)
  ) {
    return undefined;
  }
  return { owner: left.expression.text, name: left.name.text, value: unwrap(right) };
}

/** Top-level names that stand for other names, and the parts attached to names. */
export function findBindings(source: ts.SourceFile): { aliases: AliasFact[]; members: MemberFact[] } {
  const aliases: AliasFact[] = [];
  const members: MemberFact[] = [];

  /** The properties of `{ Header, Footer: CardFooter }` that are plain names. */
  function addParts(owner: string, object: ts.Expression | undefined): void {
    if (!object || !ts.isObjectLiteralExpression(object)) {
      return;
    }
    for (const property of object.properties) {
      if (ts.isShorthandPropertyAssignment(property)) {
        members.push({ owner, name: property.name.text, local: property.name.text });
      } else if (ts.isPropertyAssignment(property) && ts.isIdentifier(property.initializer)) {
        members.push({ owner, name: property.name.getText(), local: property.initializer.text });
      }
    }
  }

  /** `name = value`, where `name` is a constant or 'default'. */
  function bind(name: string, value: ts.Expression): void {
    const inner = unwrap(value);
    if (ts.isIdentifier(inner)) {
      if (inner.text !== name) {
        aliases.push({ name, target: inner.text });
      }
    } else if (ts.isCallExpression(inner) && inner.expression.getText() === 'Object.assign') {
      // Object.assign changes its first argument and returns it.
      const [target, ...parts] = inner.arguments;
      if (target && ts.isIdentifier(target)) {
        aliases.push({ name, target: target.text });
        parts.forEach((part) => addParts(target.text, part));
      }
    } else {
      addParts(name, inner);
    }
  }

  for (const statement of source.statements) {
    if (ts.isVariableStatement(statement)) {
      for (const { name, initializer } of statement.declarationList.declarations) {
        if (ts.isIdentifier(name) && initializer) {
          bind(name.text, initializer);
        }
      }
    } else if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
      // `export default Page;` is already recorded as an export of `Page`.
      if (!ts.isIdentifier(statement.expression)) {
        bind('default', statement.expression);
      }
    } else {
      const part = partAssignment(statement);
      if (part && ts.isIdentifier(part.value)) {
        members.push({ owner: part.owner, name: part.name, local: part.value.text });
      } else if (part && isFunctionValue(part.value)) {
        members.push({ owner: part.owner, name: part.name, local: `${part.owner}.${part.name}` });
      }
    }
  }
  return { aliases, members };
}
