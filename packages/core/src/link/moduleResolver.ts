import type { FileId } from '@nextmap/shared';
import ts from 'typescript';
import type { ProjectConfig } from '../discovery/discover.js';
import { joinPath, relativePath } from '../fs/paths.js';

export interface ModuleResolver {
  /** The project file `specifier` refers to; undefined for npm packages, CSS and missing files. */
  resolve(specifier: string, fromFile: FileId): FileId | undefined;
  /** Is the specifier meant to point into the project (relative, or a tsconfig alias)? */
  isLocal(specifier: string): boolean;
}

/**
 * TypeScript's own module resolution (extensions, index files, `paths`, `baseUrl`), answered from
 * discovery's file list instead of the disk. That list has no node_modules, so packages stay
 * unresolved.
 */
export function createModuleResolver(config: ProjectConfig): ModuleResolver {
  const { root, aliases } = config;
  const files = new Set(config.projectFiles);
  const options: ts.CompilerOptions = {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowJs: true,
    jsx: ts.JsxEmit.Preserve,
    baseUrl: aliases.baseUrl,
    paths: aliases.paths,
    // What TypeScript itself sets when `paths` is used without `baseUrl`.
    pathsBasePath: aliases.pathsBase,
  };
  const host: ts.ModuleResolutionHost = {
    fileExists: (path) => files.has(relativePath(root, path)),
    readFile: () => undefined,
  };
  // "@/*" → "@/". A bare "*" would match every package name, so it is left out.
  const aliasPrefixes = Object.keys(aliases.paths ?? {})
    .map((pattern) => pattern.split('*')[0] ?? '')
    .filter((prefix) => prefix !== '');

  return {
    resolve(specifier, fromFile) {
      const from = joinPath(root, fromFile);
      const found = ts.resolveModuleName(specifier, from, options, host).resolvedModule;
      if (!found) {
        return undefined;
      }
      const file = relativePath(root, found.resolvedFileName);
      return files.has(file) ? file : undefined;
    },
    isLocal: (specifier) =>
      specifier.startsWith('.') || aliasPrefixes.some((prefix) => specifier.startsWith(prefix)),
  };
}
