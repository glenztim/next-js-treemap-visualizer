import { describe, expect, it } from 'vitest';
import { createMemoryFileSystem } from './memoryFileSystem.js';

describe('createMemoryFileSystem', () => {
  const fs = createMemoryFileSystem({
    '/repo/package.json': '{"name":"x"}',
    '/repo/app/page.tsx': 'export default function Page() {}',
    '/repo/app/blog/[slug]/page.tsx': '',
  });

  it('reads files', async () => {
    await expect(fs.readFile('/repo/package.json')).resolves.toBe('{"name":"x"}');
  });

  it('rejects missing files', async () => {
    await expect(fs.readFile('/repo/nope.ts')).rejects.toThrow(/ENOENT/);
  });

  it('lists implied directories', async () => {
    const entries = await fs.readDir('/repo/app');
    expect(entries).toEqual(
      expect.arrayContaining([
        { name: 'page.tsx', kind: 'file' },
        { name: 'blog', kind: 'directory' },
      ]),
    );
    expect(entries).toHaveLength(2);
  });

  it('stats files, directories and missing paths', async () => {
    await expect(fs.stat('/repo/app/page.tsx')).resolves.toEqual({ kind: 'file' });
    await expect(fs.stat('/repo/app/blog')).resolves.toEqual({ kind: 'directory' });
    await expect(fs.stat('/repo/app/blog/')).resolves.toEqual({ kind: 'directory' });
    await expect(fs.stat('/repo/missing')).resolves.toBeUndefined();
  });

  it('accepts Windows-style keys and lookups', async () => {
    const win = createMemoryFileSystem({ 'C:\\proj\\app\\page.tsx': 'x' });
    await expect(win.readFile('C:/proj/app/page.tsx')).resolves.toBe('x');
    await expect(win.readDir('C:/proj')).resolves.toEqual([{ name: 'app', kind: 'directory' }]);
  });
});
