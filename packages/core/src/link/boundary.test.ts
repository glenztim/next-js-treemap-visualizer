import { describe, expect, it } from 'vitest';
import type { FileFacts } from '../extract/Parser.js';
import { findBoundaries, type Entries } from './boundary.js';
import { createExportIndex } from './exportIndex.js';

/** Facts for files that import each other by their IDs: `file: [directive, ...imports]`. */
function project(files: Record<string, [FileFacts['directive'], ...string[]]>) {
  return new Map<string, FileFacts>(
    Object.entries(files).map(([file, [directive, ...imports]]) => [
      file,
      {
        loc: 1,
        exports: [],
        reexports: [],
        aliases: [],
        members: [],
        components: [],
        imports: imports.map((specifier) => ({ local: specifier, imported: 'default', specifier })),
        ...(directive && { directive }),
      },
    ]),
  );
}

const resolver = { resolve: (specifier: string) => specifier, isLocal: () => true };

const boundaries = (facts: Map<string, FileFacts>, entries: Entries) =>
  findBoundaries(facts, resolver, createExportIndex((file) => facts.get(file), resolver), entries);

describe('findBoundaries', () => {
  it('keeps a "use server" file on the server, even when client code imports it', () => {
    const facts = project({
      page: [undefined, 'form'],
      form: ['use client', 'actions'],
      actions: ['use server', 'db'],
      db: [undefined],
    });
    const result = boundaries(facts, { server: ['page'], client: [] });
    expect(result.get('actions')).toEqual({ boundary: 'server', boundaryReason: 'directive' });
    expect(result.get('db')).toEqual({ boundary: 'server', boundaryReason: 'none' });
  });

  it('treats a client entry (instrumentation-client) as client code', () => {
    const facts = project({ entry: [undefined, 'analytics'], analytics: [undefined] });
    const result = boundaries(facts, { server: [], client: ['entry'] });
    expect(result.get('entry')?.boundary).toBe('client');
    expect(result.get('analytics')).toEqual({ boundary: 'client', boundaryReason: 'inherited' });
  });

  it('gets through an import cycle', () => {
    const facts = project({ a: ['use client', 'b'], b: [undefined, 'a', 'b'] });
    expect(boundaries(facts, { server: ['a'], client: [] }).get('b')?.boundary).toBe('client');
  });
});
