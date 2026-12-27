import ts from 'typescript';
import type { AnalyzeContext } from '../context.js';
import { addDiagnostic } from '../diagnostics.js';
import { dirname, joinPath, relativePath } from '../fs/paths.js';

/** The parts of tsconfig/jsconfig that decide what an import specifier points to. */
export interface PathAliases {
  /** Absolute. */
  baseUrl?: string;
  /** e.g. { "@/*": ["./src/*"] } */
  paths?: Record<string, string[]>;
  /** Absolute folder of the config that defines `paths`; used when there is no baseUrl. */
  pathsBase?: string;
}

/**
 * Reads tsconfig.json (else jsconfig.json) and follows relative `extends`. The TypeScript reader is
 * used because these files may contain comments and trailing commas.
 */
export async function readPathAliases(ctx: AnalyzeContext, root: string): Promise<PathAliases> {
  for (const name of ['tsconfig.json', 'jsconfig.json']) {
    const path = joinPath(root, name);
    if ((await ctx.fs.stat(path))?.kind === 'file') {
      return readChain(ctx, root, path, new Set());
    }
  }
  return {};
}

interface RawConfig {
  extends?: string | string[];
  compilerOptions?: { baseUrl?: string; paths?: Record<string, string[]> };
}

/** `seen` stops configs that extend each other. */
async function readChain(ctx: AnalyzeContext, root: string, path: string, seen: Set<string>): Promise<PathAliases> {
  if (seen.has(path)) {
    return {};
  }
  seen.add(path);
  const file = relativePath(root, path);

  let text: string;
  try {
    text = await ctx.fs.readFile(path);
  } catch {
    addDiagnostic(ctx, {
      severity: 'warning',
      code: 'discovery/unreadable-tsconfig',
      message: 'This config could not be read, so some imports may not resolve.',
      file,
    });
    return {};
  }
  const parsed = ts.parseConfigFileTextToJson(path, text);
  if (parsed.error) {
    addDiagnostic(ctx, {
      severity: 'warning',
      code: 'discovery/invalid-tsconfig',
      message: 'This config is not valid, so some imports may not resolve.',
      file,
    });
    return {};
  }
  const config = (parsed.config ?? {}) as RawConfig;

  // Parents first; what a child sets replaces what it inherits.
  let result: PathAliases = {};
  for (const parent of [config.extends ?? []].flat()) {
    if (!/^(\.{1,2}\/|\/|[A-Za-z]:)/.test(parent)) {
      addDiagnostic(ctx, {
        severity: 'info',
        code: 'discovery/unsupported-extends',
        message: `"extends": "${parent}" refers to a package and was not followed.`,
        file,
      });
      continue;
    }
    let parentPath = parent.startsWith('.') ? joinPath(dirname(path), parent) : parent;
    if ((await ctx.fs.stat(parentPath))?.kind !== 'file') {
      parentPath += '.json';
    }
    result = { ...result, ...(await readChain(ctx, root, parentPath, seen)) };
  }

  const { baseUrl, paths } = config.compilerOptions ?? {};
  if (baseUrl !== undefined) {
    result.baseUrl = joinPath(dirname(path), baseUrl);
  }
  if (paths !== undefined) {
    result.paths = paths;
    result.pathsBase = dirname(path);
  }
  return result;
}
