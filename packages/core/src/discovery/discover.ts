import type { AnalyzeContext } from '../context.js';
import { addDiagnostic } from '../diagnostics.js';
import { basename, dirname, joinPath } from '../fs/paths.js';
import { DEFAULT_PAGE_EXTENSIONS } from '../routes/classifyFile.js';
import { classifyRootFile } from '../routes/classifyRootFile.js';
import { findAppDir } from './findAppDir.js';
import {
  mentionsPageExtensions,
  NEXT_CONFIG_FILES,
  readNextConfigLiterals,
  type NextConfigLiterals,
} from './nextConfig.js';
import { readNextInfo, type NextInfo } from './packageJson.js';
import { readPathAliases, type PathAliases } from './tsconfig.js';
import { walkFiles } from './walk.js';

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
  /** Entries of pageExtensions that next.config only adds under a condition. */
  conditionalPageExtensions?: string[];
  basePath?: string;
  /** Project-relative paths of proxy/middleware/instrumentation files (see classifyRootFile). */
  rootFiles: string[];
  /** Project-relative paths of every file under appDir, sorted. */
  appFiles: string[];
  /** Every file in the project (without SKIPPED_DIRS): what imports can resolve to. */
  projectFiles: string[];
  /** Import aliases from tsconfig/jsconfig; {} if there are none. */
  aliases: PathAliases;
}

/**
 * Discovery stage (the only stage in M1 that touches the disk, via ctx.fs).
 * Order: package.json → tsconfig/jsconfig → next.config.* → app directory → files.
 *
 * - No package.json, or invalid JSON → isNext false + diagnostic 'discovery/no-package-json'
 *   or 'discovery/invalid-package-json'. Keep going where possible.
 * - No app directory → appDir undefined, appFiles [], diagnostic 'discovery/no-app-dir'.
 * - Root files live in the folder that contains the app directory: the project root for 'app',
 *   `src/` for 'src/app' (a root-level proxy.ts is ignored by Next.js in that case).
 */
export async function discoverProject(ctx: AnalyzeContext, root: string): Promise<ProjectConfig> {
  const info = await readPackageJson(ctx, root);
  const aliases = await readPathAliases(ctx, root);
  const nextConfig = await readNextConfig(ctx, root);
  const appDir = await findAppDir(ctx.fs, root);

  let appFiles: string[] = [];
  let projectFiles: string[] = [];
  let rootFiles: string[] = [];
  if (appDir === undefined) {
    addDiagnostic(ctx, {
      severity: 'error',
      code: 'discovery/no-app-dir',
      message: 'No app/ or src/app/ directory. Only the App Router is supported.',
    });
  } else {
    projectFiles = await walkFiles(ctx, root, root);
    appFiles = projectFiles.filter((file) => file.startsWith(`${appDir}/`));
    rootFiles = await findRootFiles(ctx, root, dirname(appDir));
  }

  return {
    root,
    name: info?.name ?? basename(root),
    isNext: info?.isNext ?? false,
    nextVersion: info?.nextVersion,
    appDir,
    pageExtensions: nextConfig.pageExtensions ?? [...DEFAULT_PAGE_EXTENSIONS],
    conditionalPageExtensions: nextConfig.conditionalPageExtensions,
    basePath: nextConfig.basePath,
    rootFiles,
    appFiles,
    projectFiles,
    aliases,
  };
}

async function readPackageJson(ctx: AnalyzeContext, root: string): Promise<NextInfo | undefined> {
  const path = joinPath(root, 'package.json');
  if ((await ctx.fs.stat(path))?.kind !== 'file') {
    addDiagnostic(ctx, {
      severity: 'error',
      code: 'discovery/no-package-json',
      message: 'No package.json in the project folder.',
    });
    return undefined;
  }

  const info = readNextInfo(await ctx.fs.readFile(path));
  if (info === undefined) {
    addDiagnostic(ctx, {
      severity: 'error',
      code: 'discovery/invalid-package-json',
      message: 'package.json is not valid JSON.',
      file: 'package.json',
    });
  }
  return info;
}

/** Reads the first next.config file that exists; {} if there is none. */
async function readNextConfig(ctx: AnalyzeContext, root: string): Promise<NextConfigLiterals> {
  for (const fileName of NEXT_CONFIG_FILES) {
    const path = joinPath(root, fileName);
    if ((await ctx.fs.stat(path))?.kind === 'file') {
      const text = await ctx.fs.readFile(path);
      const literals = readNextConfigLiterals(text);
      if (literals.pageExtensions === undefined && mentionsPageExtensions(text)) {
        addDiagnostic(ctx, {
          severity: 'warning',
          code: 'discovery/unreadable-page-extensions',
          message:
            'pageExtensions could not be read, so the defaults are used. Some routes may be missing.',
          file: fileName,
        });
      }
      return literals;
    }
  }
  return {};
}

/** `folder` is project-relative: '.' for app/, 'src' for src/app/. */
async function findRootFiles(ctx: AnalyzeContext, root: string, folder: string): Promise<string[]> {
  const entries = await ctx.fs.readDir(joinPath(root, folder));
  return entries
    .filter((entry) => entry.kind === 'file' && classifyRootFile(entry.name) !== null)
    .map((entry) => joinPath(folder, entry.name))
    .sort();
}
