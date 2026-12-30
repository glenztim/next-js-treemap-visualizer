// Follows a name from the file that uses it to the declaration behind it: through imports,
// re-exports (barrel files), aliases such as `memo(Row)`, and parts such as `Card.Header`.
import type { FileId } from '@nextmap/shared';
import { aliasTarget, type FileFacts } from '../extract/Parser.js';
import type { ModuleResolver } from './moduleResolver.js';

/** What a JSX tag stands for. */
export type TagTarget =
  /** A component of the project. `via` lists the other files the name was followed through. */
  | { kind: 'component'; file: FileId; name: string; via: FileId[] }
  /**
   * A component from a package, which is not read. `name` is what the package exports: 'Clock',
   * 'Dialog.Root', or 'default'.
   */
  | { kind: 'package'; specifier: string; name: string }
  /** Nothing to draw and nothing to report: a variable, a context provider, one of React's own tags. */
  | { kind: 'none' }
  /** The import should lead into the project, but there is no such file. */
  | { kind: 'unresolved-import'; specifier: string }
  | { kind: 'unresolved-component'; specifier: string };

export interface ExportIndex {
  resolveTag(file: FileId, tag: string): TagTarget;
  /** The files the export `name` of `file` is followed through, `file` first. */
  exportChain(file: FileId, name: string): FileId[];
  /** The component behind a default export that `file` only passes on from another file. */
  passedOnDefault(file: FileId): Extract<TagTarget, { kind: 'component' }> | undefined;
}

/** A name in a file, or a whole module (`import * as`). */
type Binding = { file: FileId; name: string } | { file: FileId; name: '*' };

/** An export of a package; `name` is '*' for the module as a whole. */
type External = { specifier: string; name: string };

/** Where following a name ended: at a binding, or outside the project. undefined: nowhere. */
type Found = { binding: Binding; via: FileId[] } | External | undefined;

const isExternal = (found: Found): found is External => !!found && 'specifier' in found;

/** `React.Suspense`, `Fragment` and the like are not components worth a box. */
const isDrawn = (external: External) => external.specifier !== 'react';

/** The part `part` of a package export. */
const partOf = (name: string, part: string) => (name === '*' ? part : `${name}.${part}`);

/** The specifiers `facts` hands on to whoever imports it. Those files are needed to follow names. */
export function forwardedSpecifiers(facts: FileFacts): string[] {
  const handedOn = new Set([
    ...facts.exports.map((e) => e.local),
    ...facts.aliases.map((a) => a.target),
    ...facts.members.map((m) => m.local),
  ]);
  return [
    ...facts.reexports.map((r) => r.specifier),
    ...facts.imports.filter((i) => handedOn.has(i.local)).map((i) => i.specifier),
  ];
}

export function createExportIndex(
  factsOf: (file: FileId) => FileFacts | undefined,
  resolver: ModuleResolver,
): ExportIndex {
  /**
   * Goes to the module `specifier` names and continues there with `then`. If that module is a
   * package, the answer is its export `name`.
   */
  function into(from: FileId, specifier: string, name: string, then: (file: FileId) => Found): Found {
    const file = resolver.resolve(specifier, from);
    if (file === undefined) {
      return resolver.isLocal(specifier) ? undefined : { specifier, name };
    }
    const found = then(file);
    return found && !isExternal(found) ? { binding: found.binding, via: [file, ...found.via] } : found;
  }

  const wholeModule = (file: FileId): Found => ({ binding: { file, name: '*' }, via: [] });

  /** `seen` stops barrels that point at each other. */
  function followLocal(file: FileId, local: string, seen: Set<string>): Found {
    const facts = factsOf(file);
    if (!facts) {
      return undefined;
    }
    const name = aliasTarget(facts, local);
    const imported = facts.imports.find((i) => i.local === name);
    if (!imported) {
      return { binding: { file, name }, via: [] };
    }
    const { specifier, imported: wanted } = imported;
    if (wanted === undefined) {
      return undefined;
    }
    return into(file, specifier, wanted, (target) =>
      wanted === '*' ? wholeModule(target) : followExport(target, wanted, seen),
    );
  }

  function followExport(file: FileId, name: string, seen: Set<string>): Found {
    const facts = factsOf(file);
    const key = `${file}#${name}`;
    if (!facts || seen.has(key)) {
      return undefined;
    }
    seen.add(key);

    const own = facts.exports.find((e) => e.exported === name);
    if (own) {
      return followLocal(file, own.local, seen);
    }
    const named = facts.reexports.find((r) => r.exported === name);
    if (named) {
      return into(file, named.specifier, named.imported!, (target) =>
        named.imported === '*' ? wholeModule(target) : followExport(target, named.imported!, seen),
      );
    }
    // `export * from` never passes on the default export.
    // Packages are not read, so of several that could have the name, the first is taken.
    let fromPackage: External | undefined;
    for (const star of name === 'default' ? [] : facts.reexports) {
      if (star.exported === undefined) {
        const found = into(file, star.specifier, name, (target) => followExport(target, name, seen));
        if (isExternal(found)) {
          fromPackage ??= found;
        } else if (found) {
          return found;
        }
      }
    }
    return fromPackage;
  }

  /** The part `name` of what `found` points at: `Bar` in `<Foo.Bar>`. */
  function followPart(found: Found, name: string): Found {
    if (!found) {
      return found;
    }
    if (isExternal(found)) {
      return { specifier: found.specifier, name: partOf(found.name, name) };
    }
    const { file } = found.binding;
    const seen = new Set<string>();
    let next: Found;
    if (found.binding.name === '*') {
      next = followExport(file, name, seen);
    } else {
      const owner = found.binding.name;
      const part = factsOf(file)?.members.find((m) => m.owner === owner && m.name === name);
      next = part && followLocal(file, part.local, seen);
    }
    return next && !isExternal(next) ? { binding: next.binding, via: [...found.via, ...next.via] } : next;
  }

  /** `found` as a component, if that is what it is. */
  function asComponent(found: Found): Extract<TagTarget, { kind: 'component' }> | undefined {
    if (!found || isExternal(found)) {
      return undefined;
    }
    const { binding, via } = found;
    return factsOf(binding.file)?.components.some((c) => c.name === binding.name)
      ? { kind: 'component', file: binding.file, name: binding.name, via }
      : undefined;
  }

  return {
    resolveTag(file, tag) {
      const [head = tag, ...parts] = tag.split('.');
      const imported = factsOf(file)?.imports.find((i) => i.local === head);
      if (imported && resolver.resolve(imported.specifier, file) === undefined && resolver.isLocal(imported.specifier)) {
        return { kind: 'unresolved-import', specifier: imported.specifier };
      }

      const found = parts.reduce(followPart, followLocal(file, head, new Set()));
      if (isExternal(found)) {
        const name = found.name === '*' ? head : found.name;
        return isDrawn(found) ? { kind: 'package', specifier: found.specifier, name } : { kind: 'none' };
      }
      const component = asComponent(found);
      if (component) {
        return component;
      }
      // Without an import there is no file that should have had it: a variable, or a context.
      const isContext = parts.at(-1) === 'Provider' || parts.at(-1) === 'Consumer';
      return !imported || isContext
        ? { kind: 'none' }
        : { kind: 'unresolved-component', specifier: imported.specifier };
    },

    exportChain(file, name) {
      const found = followExport(file, name, new Set());
      return found && !isExternal(found) ? [file, ...found.via] : [file];
    },

    passedOnDefault(file) {
      const component = asComponent(followExport(file, 'default', new Set()));
      return component && component.file !== file ? component : undefined;
    },
  };
}
