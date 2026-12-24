import type { AnalyzeContext } from '../context.js';

export interface ProjectConfig {
  /** Absolute POSIX path. The only absolute path that leaves discovery. */
  root: string;
  /** package.json "name", else the root folder name. */
  name: string;
  isNext: boolean;
  nextVersion?: string;
  /** Project-relative: 'app' | 'src/app'; undefined if there is no app directory. */
  appDir?: string;
  /** From next.config if written as a literal, else DEFAULT_PAGE_EXTENSIONS. */
  pageExtensions: string[];
  basePath?: string;
  /** Project-relative paths of proxy/middleware/instrumentation files (see classifyRootFile). */
  rootFiles: string[];
  /** Project-relative paths of every file under appDir, sorted. */
  appFiles: string[];
}

/**
 * Discovery stage (the only stage in M1 that touches the disk, via ctx.fs).
 * Order: package.json → next.config.* → app directory → files.
 *
 * - No package.json, or invalid JSON → isNext false + diagnostic 'discovery/no-package-json'
 *   or 'discovery/invalid-package-json'. Keep going where possible.
 * - No app directory → appDir undefined, appFiles [], diagnostic 'discovery/no-app-dir'.
 * - Root files live in the folder that contains the app directory: the project root for 'app',
 *   `src/` for 'src/app' (a root-level proxy.ts is ignored by Next.js in that case).
 */
export async function discoverProject(ctx: AnalyzeContext, root: string): Promise<ProjectConfig> {
  throw new Error('TODO(M1): discoverProject');
}
