// What extraction knows about ONE file (rule 6). Nothing here depends on any other file, so it can
// later be cached by content hash. Internal to core: not part of the ProjectModel contract.
import type { ComponentMetrics, FileId } from '@nextmap/shared';

export interface ImportFact {
  /** The name used inside this file: `Nav` in `import { Navbar as Nav } from './navbar'`. */
  local: string;
  /**
   * The name the other module exports: `Navbar` above, 'default' for a default import, '*' for
   * `import * as`. Absent if a lazy loader picks the export in a way that cannot be read from the
   * source.
   */
  imported?: string;
  specifier: string;
}

export interface ExportFact {
  /** The name other files import ('default' for the default export). */
  exported: string;
  /** The name of the declaration in this file ('default' if it has none). */
  local: string;
}

/** `export … from`: the name is passed on without being usable in this file. */
export interface ReexportFact {
  /** The name other files import; absent for `export * from`. */
  exported?: string;
  /** The name the other module exports, '*' for `export * as`; absent for `export * from`. */
  imported?: string;
  specifier: string;
}

/** `const Row = memo(RowImpl)`: a name that stands for another name in the same file. */
export interface AliasFact {
  name: string;
  target: string;
}

/** A part attached to a name: `Card.Header = CardHeader`, or a property of `{ Header: CardHeader }`. */
export interface MemberFact {
  owner: string;
  name: string;
  /** The name in this file that holds the part ("Card.Header" if it is written in place). */
  local: string;
}

export interface JsxUse {
  /** As written: "Navbar", "Menu.Item". Lowercase tags are DOM elements and are left out. */
  tag: string;
  line: number;
  /**
   * Index, in the same component's `jsx` list, of the nearest component tag whose element contains
   * this one (as children or inside a prop): `Navbar` in `<Providers><Navbar /></Providers>` has
   * the index of `Providers`. DOM elements and fragments in between are skipped. Absent at the top.
   */
  parent?: number;
}

export interface ComponentFact {
  /** 'default' for an anonymous default export. */
  name: string;
  startLine: number;
  endLine: number;
  metrics: ComponentMetrics;
  jsx: JsxUse[];
}

export interface FileFacts {
  /** Non-blank lines in the file. */
  loc: number;
  /** "use client" or "use server" at the top of the file. */
  directive?: 'use client' | 'use server';
  imports: ImportFact[];
  exports: ExportFact[];
  reexports: ReexportFact[];
  aliases: AliasFact[];
  members: MemberFact[];
  components: ComponentFact[];
}

/** All parsing goes through this interface (rule 5), so the parser can be swapped. */
export interface Parser {
  parse(file: FileId, text: string): FileFacts;
}

/** The name a chain of aliases ends at: "RowImpl" for `Row` in `const Row = memo(RowImpl)`. */
export function aliasTarget(facts: FileFacts, name: string): string {
  const seen = new Set<string>();
  let current = name;
  while (!seen.has(current)) {
    seen.add(current);
    current = facts.aliases.find((alias) => alias.name === current)?.target ?? current;
  }
  return current;
}
