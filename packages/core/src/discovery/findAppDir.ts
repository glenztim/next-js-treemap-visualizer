import type { FileSystem } from '../fs/FileSystem.js';

/**
 * Returns the project-relative app directory: 'app' or 'src/app', or undefined if neither
 * exists as a directory. If both exist, Next.js uses the root `app/` and ignores `src/app/`.
 * `root` is an absolute POSIX path.
 */
export async function findAppDir(fs: FileSystem, root: string): Promise<'app' | 'src/app' | undefined> {
  throw new Error('TODO(M1): findAppDir');
}
