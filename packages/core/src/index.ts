import type { Diagnostic, RouteNode } from '@nextmap/shared';
import { createContext } from './context.js';
import { discoverProject, type ProjectConfig } from './discovery/discover.js';
import type { FileSystem } from './fs/FileSystem.js';
import { createNodeFileSystem } from './fs/nodeFileSystem.js';
import { buildRouteTree } from './routes/buildRouteTree.js';

export type { AnalyzeContext } from './context.js';
export type { FileSystem, DirEntry, FileStat } from './fs/FileSystem.js';
export type { ProjectConfig } from './discovery/discover.js';
export { createNodeFileSystem } from './fs/nodeFileSystem.js';
export { createMemoryFileSystem } from './fs/memoryFileSystem.js';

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
