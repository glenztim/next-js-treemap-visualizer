import { MODEL_VERSION, type Diagnostic, type FileId, type ProjectModel, type RouteFile, type RouteNode } from '@nextmap/shared';
import { createContext } from './context.js';
import { addDiagnostic } from './diagnostics.js';
import { discoverProject, type ProjectConfig } from './discovery/discover.js';
import { collectFileFacts } from './extract/collectFacts.js';
import type { FileSystem } from './fs/FileSystem.js';
import { createNodeFileSystem } from './fs/nodeFileSystem.js';
import { findBoundaries } from './link/boundary.js';
import { linkComponents } from './link/linkComponents.js';
import { createModuleResolver } from './link/moduleResolver.js';
import { buildRouteTree } from './routes/buildRouteTree.js';

export type { AnalyzeContext } from './context.js';
export type { FileSystem, DirEntry, FileStat } from './fs/FileSystem.js';
export type { ProjectConfig } from './discovery/discover.js';
export { createNodeFileSystem } from './fs/nodeFileSystem.js';
export { createMemoryFileSystem } from './fs/memoryFileSystem.js';
export { toPosixPath } from './fs/paths.js';
export { readNextInfo, type NextInfo } from './discovery/packageJson.js';

export interface AnalyzeOptions {
  fs?: FileSystem;
  signal?: AbortSignal;
}

export interface RoutesResult {
  config: ProjectConfig;
  /** null when the project has no app directory. */
  routes: RouteNode | null;
  diagnostics: Diagnostic[];
}

/** M1 pipeline: discover → routes. `root` is an absolute POSIX path. */
export async function analyzeRoutes(root: string, options: AnalyzeOptions = {}): Promise<RoutesResult> {
  const ctx = createContext({ fs: options.fs ?? createNodeFileSystem(), signal: options.signal });
  const config = await discoverProject(ctx, root);
  const routes = config.appDir === undefined ? null : buildRouteTree(config, ctx);
  return { config, routes, diagnostics: ctx.diagnostics };
}

/** Every file the route tree mentions. */
function routeFiles(node: RouteNode): RouteFile[] {
  return [...node.files, ...node.children.flatMap(routeFiles)];
}

/**
 * The whole analysis, as far as it exists. `root` is an absolute POSIX path.
 * Rejects only when `signal` aborts; every other problem becomes a diagnostic.
 */
export async function analyzeProject(root: string, options: AnalyzeOptions = {}): Promise<ProjectModel> {
  const ctx = createContext({ fs: options.fs ?? createNodeFileSystem(), signal: options.signal });
  const config = await discoverProject(ctx, root);
  if (!config.isNext) {
    addDiagnostic(ctx, {
      severity: 'warning',
      code: 'discovery/not-next',
      message: 'This does not look like a Next.js project (no "next" dependency).',
    });
  }

  // Without an app directory the model still has a root node, just an empty one.
  const routes: RouteNode =
    config.appDir === undefined
      ? { id: 'app', segment: '', info: { kind: 'static', urlPart: null }, urlPath: '/', files: [], children: [] }
      : buildRouteTree(config, ctx);
  // extract, starting at the route files, then link.
  const resolver = createModuleResolver(config);
  const entries = routeFiles(routes);
  const entryFiles = entries.map((e) => e.file);
  const { facts, exports } = await collectFileFacts(ctx, root, entryFiles, resolver);
  const { files, components } = linkComponents(ctx, facts, exports, new Set(entryFiles));
  const inBrowser = (entry: RouteFile) => entry.kind === 'instrumentation-client';
  const boundaries = findBoundaries(facts, resolver, exports, {
    server: entries.filter((e) => !inBrowser(e)).map((e) => e.file),
    client: entries.filter(inBrowser).map((e) => e.file),
  });
  for (const [file, boundary] of boundaries) {
    Object.assign(files[file]!, boundary);
  }

  return {
    version: MODEL_VERSION,
    name: config.name,
    routes,
    files,
    components,
    diagnostics: ctx.diagnostics,
  };
}
