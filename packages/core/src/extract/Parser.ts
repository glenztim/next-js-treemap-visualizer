// What extraction knows about ONE file (rule 6). Nothing here depends on any other file, so it can
// later be cached by content hash. Internal to core: not part of the ProjectModel contract.
import type { ComponentMetrics, FileId } from '@nextmap/shared';

export interface ImportFact {
  /** The name used inside this file: `Nav` in `import { Navbar as Nav } from './navbar'`. */
  local: string;
  /**
   * The name the other module exports: `Navbar` above, 'default' for a default import. Absent if a
   * lazy loader picks the export in a way that cannot be read from the source.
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
  imports: ImportFact[];
  exports: ExportFact[];
  components: ComponentFact[];
}

/** All parsing goes through this interface (rule 5), so the parser can be swapped. */
export interface Parser {
  parse(file: FileId, text: string): FileFacts;
}

/** The import that brought `tag` into the file, or undefined (declared here, or a variable). */
export function importBehind(facts: FileFacts, tag: string): ImportFact | undefined {
  return facts.imports.find((candidate) => candidate.local === tag);
}
