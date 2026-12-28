import type { FileId, FileInfo } from '@nextmap/shared';
import type { FileFacts } from '../extract/Parser.js';
import type { ExportIndex } from './exportIndex.js';
import type { ModuleResolver } from './moduleResolver.js';

export type Boundary = Pick<FileInfo, 'boundary' | 'boundaryReason'>;

/** Where execution starts: route files run on the server, `instrumentation-client` in the browser. */
export interface Entries {
  server: FileId[];
  client: FileId[];
}

/**
 * Which side each file's code ends up on, following imports:
 * - client: a "use client" file, a client entry, and everything they import;
 * - server: everything the server entries import, up to the next "use client" file;
 * - shared: reached from both sides.
 * A "use server" file always stays on the server: client code only calls it, so what it imports
 * does not travel to the browser.
 *
 * A name is followed to where it is declared, so an import through a barrel reaches the file behind
 * it and not everything else the barrel lists. Only the files on the map are walked, so a chain
 * through a file nobody renders (a utility that imports a component) is not seen.
 */
export function findBoundaries(
  facts: ReadonlyMap<FileId, FileFacts>,
  resolver: ModuleResolver,
  exports: ExportIndex,
  entries: Entries,
): Map<FileId, Boundary> {
  const dependencies = dependencyGraph(facts, resolver, exports, entries);
  const imports = (file: FileId) => [...(dependencies.get(file) ?? [])];
  const directive = (file: FileId) => facts.get(file)?.directive;

  /** Every parsed file reachable from `starts`, not entering those `stopsAt` accepts. */
  function reach(starts: FileId[], stopsAt: (file: FileId) => boolean): Set<FileId> {
    const seen = new Set<FileId>();
    const queue = starts.filter((file) => facts.has(file) && !stopsAt(file));
    for (const file of queue) {
      if (!seen.has(file)) {
        seen.add(file);
        queue.push(...imports(file).filter((next) => facts.has(next) && !stopsAt(next)));
      }
    }
    return seen;
  }

  const clientStarts = [...facts.keys()].filter((file) => directive(file) === 'use client');
  const client = reach([...clientStarts, ...entries.client], (file) => directive(file) === 'use server');
  const server = reach(entries.server, (file) => directive(file) === 'use client' || entries.client.includes(file));

  const result = new Map<FileId, Boundary>();
  for (const file of facts.keys()) {
    const boundary = !client.has(file) ? 'server' : server.has(file) ? 'shared' : 'client';
    const boundaryReason = directive(file) ? 'directive' : boundary === 'server' ? 'none' : 'inherited';
    result.set(file, { boundary, boundaryReason });
  }
  return result;
}

/**
 * Which files each file depends on. Every file a name is followed through counts. What comes after
 * a "use client" barrel hangs off that barrel, because that is where the client code starts.
 */
function dependencyGraph(
  facts: ReadonlyMap<FileId, FileFacts>,
  resolver: ModuleResolver,
  exports: ExportIndex,
  entries: Entries,
): Map<FileId, Set<FileId>> {
  const graph = new Map<FileId, Set<FileId>>();

  function add(from: FileId, chain: FileId[]): void {
    let source = from;
    for (const file of chain) {
      if (file !== source) {
        graph.set(source, (graph.get(source) ?? new Set()).add(file));
      }
      if (facts.get(file)?.directive === 'use client') {
        source = file;
      }
    }
  }

  for (const [file, fileFacts] of facts) {
    for (const { specifier, imported } of fileFacts.imports) {
      const target = resolver.resolve(specifier, file);
      if (target !== undefined) {
        add(file, imported && imported !== '*' ? exports.exportChain(target, imported) : [target]);
      }
    }
    // Tags reach further than imports: `<UI.Button>` goes through a module to the file behind it.
    for (const { jsx } of fileFacts.components) {
      for (const { tag } of jsx) {
        const target = exports.resolveTag(file, tag);
        if (target.kind === 'component') {
          add(file, [...target.via, target.file]);
        }
      }
    }
  }
  for (const file of entries.server) {
    const passedOn = exports.passedOnDefault(file);
    if (passedOn) {
      add(file, [...passedOn.via, passedOn.file]);
    }
  }
  return graph;
}
