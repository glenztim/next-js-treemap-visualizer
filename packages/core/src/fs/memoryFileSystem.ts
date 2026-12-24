import type { DirEntry, FileSystem } from './FileSystem.js';
import { dirname, basename, toPosixPath } from './paths.js';

/**
 * In-memory FileSystem for tests. Keys are absolute paths, values are file contents.
 * Directories are implied by the file paths.
 *
 *   createMemoryFileSystem({ '/repo/package.json': '{}', '/repo/app/page.tsx': '...' })
 */
export function createMemoryFileSystem(files: Record<string, string>): FileSystem {
  const fileContents = new Map<string, string>();
  const dirChildren = new Map<string, Map<string, DirEntry['kind']>>();

  const addChild = (dir: string, name: string, kind: DirEntry['kind']) => {
    let children = dirChildren.get(dir);
    if (!children) {
      children = new Map();
      dirChildren.set(dir, children);
    }
    children.set(name, kind);
  };

  for (const [rawPath, content] of Object.entries(files)) {
    const path = normalize(rawPath);
    fileContents.set(path, content);
    let child = path;
    let kind: DirEntry['kind'] = 'file';
    let parent = dirname(child);
    while (parent !== child && parent !== '.') {
      addChild(parent, basename(child), kind);
      kind = 'directory';
      child = parent;
      parent = dirname(child);
    }
  }

  const notFound = (path: string) =>
    Object.assign(new Error(`ENOENT: no such file or directory, '${path}'`), { code: 'ENOENT' });

  return {
    async readFile(path) {
      const content = fileContents.get(normalize(path));
      if (content === undefined) {
        throw notFound(path);
      }
      return content;
    },
    async readDir(path) {
      const children = dirChildren.get(normalize(path));
      if (!children) {
        throw notFound(path);
      }
      return [...children].map(([name, kind]) => ({ name, kind }));
    },
    async stat(path) {
      const p = normalize(path);
      if (fileContents.has(p)) {
        return { kind: 'file' };
      }
      return dirChildren.has(p) ? { kind: 'directory' } : undefined;
    },
  };
}

function normalize(path: string): string {
  const p = toPosixPath(path);
  return p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p;
}
