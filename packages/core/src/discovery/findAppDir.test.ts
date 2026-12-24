import { describe, expect, it } from 'vitest';
import { createMemoryFileSystem } from '../fs/memoryFileSystem.js';
import { findAppDir } from './findAppDir.js';

describe('findAppDir', () => {
  it('finds app/', async () => {
    const fs = createMemoryFileSystem({ '/repo/app/page.tsx': '' });
    await expect(findAppDir(fs, '/repo')).resolves.toBe('app');
  });

  it('finds src/app/', async () => {
    const fs = createMemoryFileSystem({ '/repo/src/app/page.tsx': '' });
    await expect(findAppDir(fs, '/repo')).resolves.toBe('src/app');
  });

  it('prefers app/ when both exist', async () => {
    const fs = createMemoryFileSystem({ '/repo/app/page.tsx': '', '/repo/src/app/page.tsx': '' });
    await expect(findAppDir(fs, '/repo')).resolves.toBe('app');
  });

  it('returns undefined when there is none', async () => {
    const fs = createMemoryFileSystem({ '/repo/pages/index.tsx': '' });
    await expect(findAppDir(fs, '/repo')).resolves.toBeUndefined();
  });

  it('ignores a file named app', async () => {
    const fs = createMemoryFileSystem({ '/repo/app': 'not a folder' });
    await expect(findAppDir(fs, '/repo')).resolves.toBeUndefined();
  });
});
