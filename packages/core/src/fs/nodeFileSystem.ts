import { readdir, readFile, stat } from 'node:fs/promises';
import type { DirEntry, FileSystem } from './FileSystem.js';

export function createNodeFileSystem(): FileSystem {
  return {
    readFile: (path) => readFile(path, 'utf8'),

    async readDir(path) {
      const entries = await readdir(path, { withFileTypes: true });
      const result: DirEntry[] = [];
      for (const entry of entries) {
        // Symlinks are skipped on purpose for now: they can create cycles.
        if (entry.isDirectory()) {
          result.push({ name: entry.name, kind: 'directory' });
        } else if (entry.isFile()) {
          result.push({ name: entry.name, kind: 'file' });
        }
      }
      return result;
    },

    async stat(path) {
      try {
        const s = await stat(path);
        if (s.isDirectory()) {
          return { kind: 'directory' };
        }
        return s.isFile() ? { kind: 'file' } : undefined;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          return undefined;
        }
        throw error;
      }
    },
  };
}
