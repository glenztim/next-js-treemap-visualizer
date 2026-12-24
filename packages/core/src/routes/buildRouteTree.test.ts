import type { RouteNode } from '@nextmap/shared';
import { describe, expect, it } from 'vitest';
import { createContext } from '../context.js';
import type { ProjectConfig } from '../discovery/discover.js';
import { createMemoryFileSystem } from '../fs/memoryFileSystem.js';
import { buildRouteTree } from './buildRouteTree.js';
import { DEFAULT_PAGE_EXTENSIONS } from './classifyFile.js';

function config(appFiles: string[], overrides: Partial<ProjectConfig> = {}): ProjectConfig {
  return {
    root: '/repo',
    name: 'repo',
    isNext: true,
    appDir: 'app',
    pageExtensions: [...DEFAULT_PAGE_EXTENSIONS],
    rootFiles: [],
    appFiles: [...appFiles].sort(),
    ...overrides,
  };
}

function build(appFiles: string[], overrides: Partial<ProjectConfig> = {}) {
  // buildRouteTree must not touch the disk: an empty filesystem proves it.
  const ctx = createContext({ fs: createMemoryFileSystem({}) });
  const tree = buildRouteTree(config(appFiles, overrides), ctx);
  return { tree, diagnostics: ctx.diagnostics };
}

function find(node: RouteNode, id: string): RouteNode | undefined {
  if (node.id === id) {
    return node;
  }
  for (const child of node.children) {
    const hit = find(child, id);
    if (hit) {
      return hit;
    }
  }
  return undefined;
}

function urlOf(tree: RouteNode, id: string): string | undefined {
  return find(tree, id)?.urlPath;
}

describe('buildRouteTree', () => {
  it('builds the root node from the app directory', () => {
    const { tree, diagnostics } = build(['app/layout.tsx', 'app/page.tsx']);
    expect(tree).toEqual<RouteNode>({
      id: 'app',
      segment: '',
      info: { kind: 'static', urlPart: null },
      urlPath: '/',
      files: [
        { kind: 'layout', file: 'app/layout.tsx' },
        { kind: 'page', file: 'app/page.tsx' },
      ],
      children: [],
    });
    expect(diagnostics).toEqual([]);
  });

  it('works with src/app', () => {
    const { tree } = build(['src/app/page.tsx', 'src/app/blog/page.tsx'], { appDir: 'src/app' });
    expect(tree.id).toBe('src/app');
    expect(urlOf(tree, 'src/app/blog')).toBe('/blog');
  });

  it('nests static and dynamic segments', () => {
    const { tree } = build(['app/blog/page.tsx', 'app/blog/[slug]/page.tsx']);
    expect(urlOf(tree, 'app/blog')).toBe('/blog');
    expect(urlOf(tree, 'app/blog/[slug]')).toBe('/blog/[slug]');
    expect(find(tree, 'app/blog/[slug]')?.info).toEqual({ kind: 'dynamic', param: 'slug', urlPart: '[slug]' });
  });

  it('route groups add no URL segment', () => {
    const { tree } = build(['app/(marketing)/layout.tsx', 'app/(marketing)/about/page.tsx']);
    expect(urlOf(tree, 'app/(marketing)')).toBe('/');
    expect(urlOf(tree, 'app/(marketing)/about')).toBe('/about');
  });

  it('parallel slots add no URL segment and hang under their parent', () => {
    const { tree } = build(['app/feed/layout.tsx', 'app/feed/page.tsx', 'app/feed/@modal/default.tsx']);
    const feed = find(tree, 'app/feed');
    expect(feed?.children.map((c) => c.segment)).toEqual(['@modal']);
    expect(urlOf(tree, 'app/feed/@modal')).toBe('/feed');
  });

  it('leaves out private folders and everything under them', () => {
    const { tree } = build(['app/page.tsx', 'app/_lib/page.tsx', 'app/_lib/nested/layout.tsx']);
    expect(find(tree, 'app/_lib')).toBeUndefined();
    expect(tree.children).toEqual([]);
  });

  it('gives no node to folders without route files', () => {
    const { tree } = build(['app/page.tsx', 'app/ui/button.tsx', 'app/ui/card.tsx']);
    expect(find(tree, 'app/ui')).toBeUndefined();
  });

  it('keeps a folder whose only route files are deeper down', () => {
    const { tree } = build(['app/shop/products/page.tsx']);
    expect(find(tree, 'app/shop')?.files).toEqual([]);
    expect(urlOf(tree, 'app/shop/products')).toBe('/shop/products');
  });

  it('ignores non-route files in node.files', () => {
    const { tree } = build(['app/page.tsx', 'app/header.tsx', 'app/globals.css']);
    expect(tree.files).toEqual([{ kind: 'page', file: 'app/page.tsx' }]);
  });

  it('includes metadata files', () => {
    const { tree } = build(['app/page.tsx', 'app/icon.svg', 'app/sitemap.ts']);
    expect(tree.files).toEqual([
      { kind: 'icon', file: 'app/icon.svg' },
      { kind: 'page', file: 'app/page.tsx' },
      { kind: 'sitemap', file: 'app/sitemap.ts' },
    ]);
  });

  it('puts root files on the root node', () => {
    const { tree } = build(['app/page.tsx'], { rootFiles: ['instrumentation.ts', 'proxy.ts'] });
    expect(tree.files).toEqual(
      expect.arrayContaining([
        { kind: 'proxy', file: 'proxy.ts' },
        { kind: 'instrumentation', file: 'instrumentation.ts' },
      ]),
    );
  });

  it('respects pageExtensions', () => {
    const { tree } = build(['app/docs/page.mdx'], { pageExtensions: ['tsx', 'mdx'] });
    expect(find(tree, 'app/docs')?.files).toEqual([{ kind: 'page', file: 'app/docs/page.mdx' }]);
  });

  it('marks files that only count because of a conditional page extension', () => {
    const { tree } = build(['app/page.tsx', 'app/admin/page.admin.tsx'], {
      pageExtensions: ['tsx', 'admin.tsx'],
      conditionalPageExtensions: ['admin.tsx'],
    });
    expect(tree.files).toStrictEqual([{ kind: 'page', file: 'app/page.tsx' }]);
    expect(find(tree, 'app/admin')?.files).toStrictEqual([
      { kind: 'page', file: 'app/admin/page.admin.tsx', conditional: true },
    ]);
  });

  it('sorts children by segment name', () => {
    const { tree } = build(['app/b/page.tsx', 'app/a/page.tsx', 'app/(group)/c/page.tsx', 'app/[id]/page.tsx']);
    expect(tree.children.map((c) => c.segment)).toEqual(['(group)', '[id]', 'a', 'b']);
  });

  describe('intercepting routes get the URL they intercept', () => {
    it('(.) is relative to the same level', () => {
      const { tree } = build(['app/feed/page.tsx', 'app/feed/(.)photo/page.tsx']);
      expect(urlOf(tree, 'app/feed/(.)photo')).toBe('/feed/photo');
    });

    it('(..) goes one route segment up; slots and groups do not count', () => {
      const { tree } = build(['app/feed/page.tsx', 'app/feed/@modal/(..)photo/[id]/page.tsx']);
      expect(urlOf(tree, 'app/feed/@modal/(..)photo')).toBe('/photo');
      expect(urlOf(tree, 'app/feed/@modal/(..)photo/[id]')).toBe('/photo/[id]');
    });

    it('(..)(..) goes two route segments up', () => {
      const { tree } = build(['app/a/b/(..)(..)photo/page.tsx']);
      expect(urlOf(tree, 'app/a/b/(..)(..)photo')).toBe('/photo');
    });

    it('(...) starts at the root', () => {
      const { tree } = build(['app/a/b/c/(...)photo/page.tsx']);
      expect(urlOf(tree, 'app/a/b/c/(...)photo')).toBe('/photo');
    });
  });

  describe('diagnostics', () => {
    it('reports invalid segments but keeps the node', () => {
      const { tree, diagnostics } = build(['app/[[slug]]/page.tsx']);
      expect(find(tree, 'app/[[slug]]')?.info.kind).toBe('invalid');
      expect(diagnostics).toEqual([
        expect.objectContaining({ severity: 'warning', code: 'routes/invalid-segment', file: 'app/[[slug]]' }),
      ]);
    });

    it('reports two pages with the same URL', () => {
      const { diagnostics } = build(['app/(a)/about/page.tsx', 'app/(b)/about/page.tsx']);
      expect(diagnostics).toEqual([expect.objectContaining({ severity: 'error', code: 'routes/duplicate-url' })]);
    });

    it('does not treat a page in a parallel slot as a duplicate', () => {
      const { diagnostics } = build(['app/feed/page.tsx', 'app/feed/@modal/page.tsx']);
      expect(diagnostics).toEqual([]);
    });

    it('does not treat an intercepting route as a duplicate', () => {
      const { diagnostics } = build(['app/photo/[id]/page.tsx', 'app/feed/@modal/(..)photo/[id]/page.tsx']);
      expect(diagnostics).toEqual([]);
    });
  });
});
