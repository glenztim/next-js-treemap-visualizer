import { MODEL_VERSION } from '@nextmap/shared';
import { describe, expect, it } from 'vitest';
import { createMemoryFileSystem } from './fs/memoryFileSystem.js';
import { analyzeProject } from './index.js';

const packageJson = JSON.stringify({ name: 'demo', dependencies: { next: '16.0.0' } });

describe('analyzeProject', () => {
  it('returns a model with line counts for the route files', async () => {
    const fs = createMemoryFileSystem({
      '/repo/package.json': packageJson,
      '/repo/app/page.tsx': 'export default function Page() {\r\n\r\n  return null;\r\n}\r\n',
      '/repo/app/favicon.ico': 'binary',
    });
    const model = await analyzeProject('/repo', { fs });
    expect(model).toMatchObject({ version: MODEL_VERSION, name: 'demo', components: {}, diagnostics: [] });
    expect(Object.keys(model.files)).toEqual(['app/page.tsx']);
    expect(model.files['app/page.tsx']?.loc).toBe(3);
  });

  it('is plain JSON', async () => {
    const fs = createMemoryFileSystem({ '/repo/package.json': packageJson, '/repo/app/page.tsx': '' });
    const model = await analyzeProject('/repo', { fs });
    expect(model).toEqual(JSON.parse(JSON.stringify(model)));
    expect(model.routes.files).toHaveLength(1);
  });

  it('gives an empty route tree and diagnostics for a folder that is not a Next.js app', async () => {
    const fs = createMemoryFileSystem({ '/repo/package.json': '{}' });
    const model = await analyzeProject('/repo', { fs });
    expect(model.routes).toMatchObject({ files: [], children: [] });
    expect(model.diagnostics.map((d) => d.code).sort()).toEqual(['discovery/no-app-dir', 'discovery/not-next']);
  });

  it('rejects when aborted', async () => {
    const fs = createMemoryFileSystem({ '/repo/package.json': packageJson, '/repo/app/page.tsx': '' });
    const signal = AbortSignal.abort();
    await expect(analyzeProject('/repo', { fs, signal })).rejects.toThrow();
  });
});
