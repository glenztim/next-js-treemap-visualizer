import type { FileSystem } from '../fs/FileSystem.js';
import { joinPath } from '../fs/paths.js';

/**
 * Returns the project-relative app directory: 'app' or 'src/app', or undefined if neither
 * exists as a directory. If both exist, Next.js uses the root `app/` and ignores `src/app/`.
 * `root` is an absolute POSIX path.
 */
export async function findAppDir(fs: FileSystem, root: string): Promise<'app' | 'src/app' | undefined> {
  // The order matters: the root `app/` wins.
  for (const candidate of ['app', 'src/app'] as const) {
    const stat = await fs.stat(joinPath(root, candidate));
    if (stat?.kind === 'directory') {
      return candidate;
    }
  }
  return undefined;
}
