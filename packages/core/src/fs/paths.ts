import { posix } from 'node:path';

/** Converts Windows separators to POSIX ("C:\\a\\b" → "C:/a/b"). */
export function toPosixPath(path: string): string {
  return path.replace(/\\/g, '/');
}

export function joinPath(...parts: string[]): string {
  return posix.join(...parts);
}

/** Project-relative POSIX path of `path` inside `root` ("" for root itself). */
export function relativePath(root: string, path: string): string {
  return posix.relative(root, path);
}

export function dirname(path: string): string {
  return posix.dirname(path);
}

export function basename(path: string): string {
  return posix.basename(path);
}
