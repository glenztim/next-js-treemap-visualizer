import type { AnalyzeContext } from '../context.js';
import { addDiagnostic } from '../diagnostics.js';
import type { DirEntry } from '../fs/FileSystem.js';
import { joinPath, relativePath } from '../fs/paths.js';

/** Directory names never descended into. */
export const SKIPPED_DIRS: ReadonlySet<string> = new Set(['node_modules', '.next', '.git']);

/**
 * Recursively lists all files under the absolute directory `dir`, returned as POSIX paths
 * relative to `relativeTo` (usually the project root), sorted. Skips SKIPPED_DIRS.
 * Call ctx.signal.throwIfAborted() as you go so a cancelled analysis stops early.
 */
export async function walkFiles(ctx: AnalyzeContext, dir: string, relativeTo: string): Promise<string[]> {
  const files: string[] = [];

  async function visit(current: string): Promise<void> {
    ctx.signal.throwIfAborted();

    let entries: DirEntry[];
    try {
      entries = await ctx.fs.readDir(current);
    } catch {
      // One unreadable folder must not abort the whole analysis.
      addDiagnostic(ctx, {
        severity: 'warning',
        code: 'discovery/unreadable-dir',
        message: 'This folder could not be read.',
        file: relativePath(relativeTo, current),
      });
      return;
    }

    for (const entry of entries) {
      const path = joinPath(current, entry.name);
      if (entry.kind === 'file') {
        files.push(relativePath(relativeTo, path));
      } else if (!SKIPPED_DIRS.has(entry.name)) {
        await visit(path);
      }
    }
  }

  await visit(dir);
  return files.sort();
}
