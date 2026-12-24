import { describe, expect, it } from 'vitest';
import { createContext } from '../context.js';
import { createMemoryFileSystem } from '../fs/memoryFileSystem.js';
import { walkFiles } from './walk.js';

describe('walkFiles', () => {
  const fs = createMemoryFileSystem({
    '/repo/app/page.tsx': '',
    '/repo/app/blog/[slug]/page.tsx': '',
    '/repo/app/blog/layout.tsx': '',
    '/repo/app/node_modules/x/index.js': '',
    '/repo/app/.next/cache.json': '',
  });

  it('lists files recursively, relative and sorted, skipping node_modules and .next', async () => {
    const ctx = createContext({ fs });
    await expect(walkFiles(ctx, '/repo/app', '/repo')).resolves.toEqual([
      'app/blog/[slug]/page.tsx',
      'app/blog/layout.tsx',
      'app/page.tsx',
    ]);
  });

  it('stops when the signal is aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const ctx = createContext({ fs, signal: controller.signal });
    await expect(walkFiles(ctx, '/repo/app', '/repo')).rejects.toThrow();
  });
});
