import type { FileId, FileInfo, RouteNode } from '@nextmap/shared';
import type { AnalyzeContext } from '../context.js';
import { addDiagnostic } from '../diagnostics.js';
import { countNonBlankLines } from '../extract/countLines.js';
import { joinPath } from '../fs/paths.js';

/** Files whose lines are worth counting. Leaves out images and icons. */
const SOURCE_FILE = /\.(tsx?|jsx?|mdx?)$/;

/**
 * FileInfo for every source file the route tree mentions. Boundaries and components are not
 * analysed yet (M2 steps 2 and 3), so every file is reported as 'server' / 'none'.
 */
export async function emitRouteFiles(
  ctx: AnalyzeContext,
  root: string,
  routes: RouteNode,
): Promise<Record<FileId, FileInfo>> {
  const files: Record<FileId, FileInfo> = {};

  async function visit(node: RouteNode): Promise<void> {
    for (const { file } of node.files) {
      ctx.signal.throwIfAborted();
      if (!SOURCE_FILE.test(file)) {
        continue;
      }
      let text: string;
      try {
        text = await ctx.fs.readFile(joinPath(root, file));
      } catch {
        addDiagnostic(ctx, {
          severity: 'warning',
          code: 'emit/unreadable-file',
          message: 'This file could not be read.',
          file,
        });
        continue;
      }
      files[file] = {
        id: file,
        boundary: 'server',
        boundaryReason: 'none',
        loc: countNonBlankLines(text),
        components: [],
      };
    }
    for (const child of node.children) {
      await visit(child);
    }
  }

  await visit(routes);
  return files;
}
