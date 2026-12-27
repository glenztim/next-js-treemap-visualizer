import { describe, expect, it } from 'vitest';
import { createContext } from '../context.js';
import { createMemoryFileSystem } from '../fs/memoryFileSystem.js';
import { discoverProject } from './discover.js';

const pkg = (deps: Record<string, string> = { next: '16.3.0' }, name = 'shop') =>
  JSON.stringify({ name, dependencies: deps });

async function discover(files: Record<string, string>) {
  const ctx = createContext({ fs: createMemoryFileSystem(files) });
  const config = await discoverProject(ctx, '/repo');
  return { config, diagnostics: ctx.diagnostics };
}

describe('discoverProject', () => {
  it('discovers a src/app project', async () => {
    const { config, diagnostics } = await discover({
      '/repo/package.json': pkg(),
      '/repo/next.config.ts': `export default { pageExtensions: ['tsx', 'mdx'], basePath: '/shop' };`,
      '/repo/src/app/layout.tsx': '',
      '/repo/src/app/page.tsx': '',
      '/repo/src/proxy.ts': '',
      '/repo/src/components/button.tsx': '',
    });
    expect(config).toEqual({
      root: '/repo',
      name: 'shop',
      isNext: true,
      nextVersion: '16.3.0',
      appDir: 'src/app',
      pageExtensions: ['tsx', 'mdx'],
      basePath: '/shop',
      rootFiles: ['src/proxy.ts'],
      appFiles: ['src/app/layout.tsx', 'src/app/page.tsx'],
      projectFiles: [
        'next.config.ts',
        'package.json',
        'src/app/layout.tsx',
        'src/app/page.tsx',
        'src/components/button.tsx',
        'src/proxy.ts',
      ],
      aliases: {},
    });
    expect(diagnostics).toEqual([]);
  });

  it('reads import aliases through a relative "extends", with comments', async () => {
    const { config, diagnostics } = await discover({
      '/repo/package.json': pkg(),
      '/repo/app/page.tsx': '',
      '/repo/config/base.json': '{ "compilerOptions": { "paths": { "@/*": ["../src/*"] } } }',
      '/repo/tsconfig.json': '{\n  // shared settings\n  "extends": "./config/base",\n}',
    });
    expect(config.aliases).toEqual({ paths: { '@/*': ['../src/*'] }, pathsBase: '/repo/config' });
    expect(diagnostics).toEqual([]);
  });

  it('uses default pageExtensions without a next.config', async () => {
    const { config } = await discover({ '/repo/package.json': pkg(), '/repo/app/page.tsx': '' });
    expect(config.pageExtensions).toEqual(['tsx', 'ts', 'jsx', 'js']);
    expect(config.basePath).toBeUndefined();
  });

  it('warns when pageExtensions cannot be read from the config', async () => {
    const { config, diagnostics } = await discover({
      '/repo/package.json': pkg(),
      '/repo/next.config.ts': `export default { pageExtensions: getExtensions() };`,
      '/repo/app/page.tsx': '',
    });
    expect(config.pageExtensions).toEqual(['tsx', 'ts', 'jsx', 'js']);
    expect(diagnostics).toEqual([
      expect.objectContaining({ code: 'discovery/unreadable-page-extensions', file: 'next.config.ts' }),
    ]);
  });

  it('passes on conditional page extensions', async () => {
    const { config, diagnostics } = await discover({
      '/repo/package.json': pkg(),
      '/repo/next.config.ts': [
        `const pageExtensions: string[] = ['tsx'];`,
        `if (process.env.VERCEL === undefined) pageExtensions.push('admin.tsx');`,
        `export default { pageExtensions };`,
      ].join('\n'),
      '/repo/app/page.tsx': '',
    });
    expect(config.pageExtensions).toEqual(['tsx', 'admin.tsx']);
    expect(config.conditionalPageExtensions).toEqual(['admin.tsx']);
    expect(diagnostics).toEqual([]);
  });

  it('finds root files next to app/', async () => {
    const { config } = await discover({
      '/repo/package.json': pkg(),
      '/repo/app/page.tsx': '',
      '/repo/middleware.ts': '',
      '/repo/instrumentation.ts': '',
    });
    expect(config.rootFiles).toEqual(['instrumentation.ts', 'middleware.ts']);
  });

  it('ignores a root-level proxy when the app lives in src/', async () => {
    const { config } = await discover({
      '/repo/package.json': pkg(),
      '/repo/src/app/page.tsx': '',
      '/repo/proxy.ts': '',
    });
    expect(config.rootFiles).toEqual([]);
  });

  it('falls back to the folder name without package.json name', async () => {
    const { config } = await discover({
      '/repo/package.json': JSON.stringify({ dependencies: { next: '16.0.0' } }),
      '/repo/app/page.tsx': '',
    });
    expect(config.name).toBe('repo');
  });

  it('reports a non-Next project', async () => {
    const { config } = await discover({ '/repo/package.json': pkg({ react: '19.0.0' }), '/repo/app/page.tsx': '' });
    expect(config.isNext).toBe(false);
  });

  it('reports a missing package.json', async () => {
    const { config, diagnostics } = await discover({ '/repo/app/page.tsx': '' });
    expect(config.isNext).toBe(false);
    expect(diagnostics).toContainEqual(expect.objectContaining({ code: 'discovery/no-package-json' }));
  });

  it('reports an invalid package.json', async () => {
    const { diagnostics } = await discover({ '/repo/package.json': '{ oops', '/repo/app/page.tsx': '' });
    expect(diagnostics).toContainEqual(expect.objectContaining({ code: 'discovery/invalid-package-json' }));
  });

  it('reports a missing app directory', async () => {
    const { config, diagnostics } = await discover({ '/repo/package.json': pkg(), '/repo/pages/index.tsx': '' });
    expect(config.appDir).toBeUndefined();
    expect(config.appFiles).toEqual([]);
    expect(diagnostics).toContainEqual(expect.objectContaining({ code: 'discovery/no-app-dir' }));
  });
});
