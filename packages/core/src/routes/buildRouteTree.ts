import type { InterceptMarker, RouteNode, SegmentInfo } from '@nextmap/shared';
import type { AnalyzeContext } from '../context.js';
import { addDiagnostic } from '../diagnostics.js';
import type { ProjectConfig } from '../discovery/discover.js';
import { classifyFile } from './classifyFile.js';
import { classifyRootFile } from './classifyRootFile.js';
import { classifySegment } from './classifySegment.js';

/** How many URL parts each intercept marker removes from the parent's URL. */
const LEVELS_UP: Record<InterceptMarker, number> = {
  '(.)': 0,
  '(..)': 1,
  '(..)(..)': 2,
  '(...)': Infinity,
};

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
 *     the same urlPath (e.g. `(a)/about/page.tsx` and `(b)/about/page.tsx`). Pages in different
 *     parallel slots do not clash: `feed/page.tsx` and `feed/@modal/page.tsx` render together.
 */
export function buildRouteTree(config: ProjectConfig, ctx: AnalyzeContext): RouteNode {
  // analyzeRoutes only calls this when there is an app directory.
  const appDir = config.appDir ?? 'app';
  const root: RouteNode = {
    id: appDir,
    segment: '',
    info: { kind: 'static', urlPart: null },
    urlPath: '/',
    files: [],
    children: [],
  };

  for (const file of config.appFiles) {
    // "app/blog/[slug]/page.tsx" → folders ["blog", "[slug]"], fileName "page.tsx"
    const folders = file.slice(appDir.length + 1).split('/');
    const fileName = folders.pop() ?? '';

    const classified = classifyFile(fileName, config.pageExtensions);
    if (classified.kind === 'other') {
      continue;
    }
    // Checked before creating nodes, so a private folder leaves no empty parents behind.
    if (folders.some((folder) => classifySegment(folder).kind === 'private')) {
      continue;
    }

    // Walk down from the root, creating the folders that do not exist yet.
    let node = root;
    for (const folder of folders) {
      node = getOrAddChild(node, folder, ctx);
    }
    const kind = classified.kind === 'special' ? classified.special : classified.metadata;
    // Metadata files do not depend on pageExtensions, so only special files can be conditional.
    const extension = fileName.slice(fileName.indexOf('.') + 1);
    const conditional =
      classified.kind === 'special' && config.conditionalPageExtensions?.includes(extension);
    node.files.push(conditional ? { kind, file, conditional } : { kind, file });
  }

  for (const file of config.rootFiles) {
    const kind = classifyRootFile(file.slice(file.lastIndexOf('/') + 1));
    if (kind) {
      root.files.push({ kind, file });
    }
  }

  sortTree(root);
  reportDuplicateUrls(root, ctx);
  return root;
}

function getOrAddChild(parent: RouteNode, segment: string, ctx: AnalyzeContext): RouteNode {
  const existing = parent.children.find((child) => child.segment === segment);
  if (existing) {
    return existing;
  }

  const info = classifySegment(segment);
  const child: RouteNode = {
    id: `${parent.id}/${segment}`,
    segment,
    info,
    urlPath: childUrlPath(parent.urlPath, info),
    files: [],
    children: [],
  };
  parent.children.push(child);

  if (info.kind === 'invalid') {
    addDiagnostic(ctx, {
      severity: 'warning',
      code: 'routes/invalid-segment',
      message: `"${segment}" is not a valid Next.js folder name.`,
      file: child.id,
    });
  }
  return child;
}

function childUrlPath(parentUrlPath: string, info: SegmentInfo): string {
  let parts = parentUrlPath.split('/').filter((part) => part !== '');
  // Groups and slots never add to a URL, so every part here is one real route level.
  if (info.intercept) {
    parts = parts.slice(0, Math.max(0, parts.length - LEVELS_UP[info.intercept]));
  }
  if (info.urlPart !== null) {
    parts.push(info.urlPart);
  }
  return '/' + parts.join('/');
}

/** Sorts files by path and folders by name, by character code (the same on every machine). */
function sortTree(node: RouteNode): void {
  node.files.sort((a, b) => compare(a.file, b.file));
  node.children.sort((a, b) => compare(a.segment, b.segment));
  node.children.forEach(sortTree);
}

function compare(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

function reportDuplicateUrls(root: RouteNode, ctx: AnalyzeContext): void {
  /** "slot + URL" → the first page or route file found there. */
  const seen = new Map<string, string>();

  function visit(node: RouteNode, slot: string): void {
    // Leaves out the whole subtree: its URLs are borrowed (intercept) or meaningless (invalid).
    if (node.info.intercept || node.info.kind === 'invalid') {
      return;
    }
    const ownSlot = node.info.kind === 'parallel' ? slot + node.segment : slot;

    for (const { kind, file } of node.files) {
      if (kind !== 'page' && kind !== 'route') {
        continue;
      }
      const key = `${ownSlot} ${node.urlPath}`;
      const first = seen.get(key);
      if (first === undefined) {
        seen.set(key, file);
      } else {
        addDiagnostic(ctx, {
          severity: 'error',
          code: 'routes/duplicate-url',
          message: `"${file}" and "${first}" both resolve to ${node.urlPath}.`,
          file,
        });
      }
    }
    node.children.forEach((child) => visit(child, ownSlot));
  }

  visit(root, '');
}
