import type { AnalyzeContext } from '../context.js';

/** Directory names never descended into. */
export const SKIPPED_DIRS: ReadonlySet<string> = new Set(['node_modules', '.next', '.git']);

/**
 * Recursively lists all files under the absolute directory `dir`, returned as POSIX paths
 * relative to `relativeTo` (usually the project root), sorted. Skips SKIPPED_DIRS.
 * Call ctx.signal.throwIfAborted() as you go so a cancelled analysis stops early.
 */
export async function walkFiles(ctx: AnalyzeContext, dir: string, relativeTo: string): Promise<string[]> {
  throw new Error('TODO(M1): walkFiles');
}
