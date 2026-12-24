import type { RouteNode } from '@nextmap/shared';
import type { AnalyzeContext } from '../context.js';
import type { ProjectConfig } from '../discovery/discover.js';

/**
 * Builds the route tree from discovery's file list. Pure: no disk access (use
 * classifySegment / classifyFile / classifyRootFile, report problems with addDiagnostic).
 *
 * Expected shape (see the tests for exact cases):
 * - The root node is the app directory: id = config.appDir, segment "", urlPath "/",
 *   info { kind: 'static', urlPart: null }.
 * - One node per folder that contains a special/metadata file somewhere below it.
 *   Folders holding only components (`app/ui/button.tsx`) get no node.
 * - `_private` folders and everything under them are left out.
 * - node.files: special and metadata files of that folder, sorted by path. "other" files are
 *   ignored here (they become components in M2). config.rootFiles go on the root node.
 * - children sorted by segment name (plain string compare).
 * - urlPath: parent's urlPath plus urlPart (groups and slots add nothing).
 *   Intercepting routes get the URL they intercept: `(.)x` → parent URL + x;
 *   `(..)x` → one route segment up + x; `(..)(..)x` two up; `(...)x` → "/x".
 *   "Route segment" means groups and slots don't count as levels.
 * - Diagnostics (never throw):
 *   - 'routes/invalid-segment' (warning) for an invalid folder name; still add the node.
 *   - 'routes/duplicate-url' (error) when two non-intercepting page/route files resolve to
 *     the same urlPath (e.g. `(a)/about/page.tsx` and `(b)/about/page.tsx`).
 */
export function buildRouteTree(config: ProjectConfig, ctx: AnalyzeContext): RouteNode {
  throw new Error('TODO(M1): buildRouteTree');
}
