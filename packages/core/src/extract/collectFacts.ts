import type { FileId } from '@nextmap/shared';
import type { AnalyzeContext } from '../context.js';
import { addDiagnostic } from '../diagnostics.js';
import { joinPath } from '../fs/paths.js';
import { createExportIndex, forwardedSpecifiers, type ExportIndex } from '../link/exportIndex.js';
import type { ModuleResolver } from '../link/moduleResolver.js';
import { countNonBlankLines } from './countLines.js';
import type { FileFacts } from './Parser.js';

const CODE_FILE = /\.(tsx?|jsx?)$/;
/** Files whose lines are worth counting. Leaves out images and icons. */
const TEXT_FILE = /\.(tsx?|jsx?|mdx?)$/;

export interface CollectedFacts {
  /** The files that belong on the map: the entries, and those that lead to a rendered component. */
  facts: Map<FileId, FileFacts>;
  /** Follows names through every file that was read, including barrels' other entries. */
  exports: ExportIndex;
}

/**
 * Reads and parses the entry files, then every file that provides a component they render, and so
 * on. Files nobody renders stay off the map. A barrel has to be read as a whole to find a name in
 * it, so some files are read without ending up there.
 */
export async function collectFileFacts(
  ctx: AnalyzeContext,
  root: string,
  entryFiles: FileId[],
  resolver: ModuleResolver,
): Promise<CollectedFacts> {
  /** Every file read so far; undefined for one without facts. */
  const parsed = new Map<FileId, FileFacts | undefined>();
  const exports = createExportIndex((file) => parsed.get(file), resolver);

  /** Parses `file` and whatever it hands on, so that names can be followed through it. */
  async function load(file: FileId): Promise<FileFacts | undefined> {
    if (parsed.has(file)) {
      return parsed.get(file);
    }
    parsed.set(file, undefined);
    ctx.signal.throwIfAborted();
    const found = TEXT_FILE.test(file) ? await extractFile(ctx, root, file) : undefined;
    parsed.set(file, found);
    if (found) {
      await loadAll(file, forwardedSpecifiers(found));
    }
    return found;
  }

  async function loadAll(from: FileId, specifiers: string[]): Promise<void> {
    for (const specifier of specifiers) {
      const target = resolver.resolve(specifier, from);
      if (target !== undefined) {
        await load(target);
      }
    }
  }

  const facts = new Map<FileId, FileFacts>();
  const entries = new Set(entryFiles);
  const queue = [...entries];
  const queued = new Set(queue);
  const enqueue = (files: FileId[]) => {
    for (const file of files) {
      if (!queued.has(file)) {
        queued.add(file);
        queue.push(file);
      }
    }
  };

  // The queue grows while it is being walked.
  for (const file of queue) {
    const found = await load(file);
    if (!found) {
      continue;
    }
    facts.set(file, found);

    const tags = found.components.flatMap((c) => c.jsx.map((use) => use.tag));
    const heads = new Set(tags.map((tag) => tag.split('.')[0]));
    await loadAll(
      file,
      found.imports.filter((i) => heads.has(i.local)).map((i) => i.specifier),
    );
    for (const tag of tags) {
      const target = exports.resolveTag(file, tag);
      if (target.kind === 'component') {
        enqueue([...target.via, target.file]);
      }
    }
    // A route file may only pass on a component: `export { default } from …`.
    const passedOn = entries.has(file) ? exports.passedOnDefault(file) : undefined;
    if (passedOn) {
      enqueue([...passedOn.via, passedOn.file]);
    }
  }
  return { facts, exports };
}

/** Errors become diagnostics (rule 7). undefined only if the file could not be read at all. */
async function extractFile(ctx: AnalyzeContext, root: string, file: FileId): Promise<FileFacts | undefined> {
  let text: string;
  try {
    text = await ctx.fs.readFile(joinPath(root, file));
  } catch {
    addDiagnostic(ctx, {
      severity: 'warning',
      code: 'extract/unreadable-file',
      message: 'This file could not be read.',
      file,
    });
    return undefined;
  }

  const empty: FileFacts = {
    loc: countNonBlankLines(text),
    imports: [],
    exports: [],
    reexports: [],
    aliases: [],
    members: [],
    components: [],
  };
  if (!CODE_FILE.test(file)) {
    return empty;
  }
  try {
    return ctx.parser.parse(file, text);
  } catch {
    addDiagnostic(ctx, {
      severity: 'warning',
      code: 'extract/parse-failed',
      message: 'This file could not be parsed.',
      file,
    });
    return empty;
  }
}
