import type { FileId } from '@nextmap/shared';
import type { AnalyzeContext } from '../context.js';
import { addDiagnostic } from '../diagnostics.js';
import { joinPath } from '../fs/paths.js';
import type { ModuleResolver } from '../link/moduleResolver.js';
import { countNonBlankLines } from './countLines.js';
import { importBehind, type FileFacts } from './Parser.js';

const CODE_FILE = /\.(tsx?|jsx?)$/;
/** Files whose lines are worth counting. Leaves out images and icons. */
const TEXT_FILE = /\.(tsx?|jsx?|mdx?)$/;

/**
 * Reads and parses the entry files, then every file that provides a component they render, and so
 * on. Files nobody renders are never read.
 */
export async function collectFileFacts(
  ctx: AnalyzeContext,
  root: string,
  entryFiles: FileId[],
  resolver: ModuleResolver,
): Promise<Map<FileId, FileFacts>> {
  const facts = new Map<FileId, FileFacts>();
  const queue = [...entryFiles];
  const queued = new Set(queue);

  // The queue grows while it is being walked.
  for (const file of queue) {
    ctx.signal.throwIfAborted();
    if (!TEXT_FILE.test(file)) {
      continue;
    }
    const found = await extractFile(ctx, root, file);
    if (!found) {
      continue;
    }
    facts.set(file, found);

    for (const { jsx } of found.components) {
      for (const { tag } of jsx) {
        const binding = importBehind(found, tag);
        const target = binding && resolver.resolve(binding.specifier, file);
        if (target && !queued.has(target)) {
          queued.add(target);
          queue.push(target);
        }
      }
    }
  }
  return facts;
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

  const empty: FileFacts = { loc: countNonBlankLines(text), imports: [], exports: [], components: [] };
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
