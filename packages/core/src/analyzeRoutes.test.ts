// End-to-end over real files: fixtures/basic-app through the Node filesystem.
import type { RouteNode } from '@nextmap/shared';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { toPosixPath } from './fs/paths.js';
import { analyzeRoutes } from './index.js';

const fixture = toPosixPath(fileURLToPath(new URL('../../../fixtures/basic-app', import.meta.url)));

/** id → urlPath for every node that has a page file. */
function pages(node: RouteNode, out: Record<string, string> = {}): Record<string, string> {
  if (node.files.some((f) => f.kind === 'page')) {
    out[node.id] = node.urlPath;
  }
  node.children.forEach((child) => pages(child, out));
  return out;
}

describe('analyzeRoutes on fixtures/basic-app', () => {
  it('finds every page with its URL', async () => {
    const result = await analyzeRoutes(fixture);
    expect(result.config.isNext).toBe(true);
    expect(result.config.appDir).toBe('app');
    expect(result.config.rootFiles).toEqual(['instrumentation.ts', 'proxy.ts']);
    expect(result.diagnostics).toEqual([]);
    expect(pages(result.routes!)).toEqual({
      'app': '/',
      'app/(marketing)/about': '/about',
      'app/blog': '/blog',
      'app/blog/[slug]': '/blog/[slug]',
      'app/docs/[...slug]': '/docs/[...slug]',
      'app/feed': '/feed',
      'app/feed/@modal/(..)photo/[id]': '/photo/[id]',
      'app/photo/[id]': '/photo/[id]',
      'app/shop/[[...filters]]': '/shop/[[...filters]]',
    });
  });

  it('has a route handler under api/', async () => {
    const result = await analyzeRoutes(fixture);
    const api = result.routes!.children.find((c) => c.segment === 'api')!;
    expect(api.children[0]?.files).toEqual([{ kind: 'route', file: 'app/api/hello/route.ts' }]);
  });
});

// Opt-in smoke test against a real project:
//   NEXTMAP_REAL_PROJECT=C:/path/to/app npm test
const realProject = process.env.NEXTMAP_REAL_PROJECT;
describe.skipIf(!realProject)('analyzeRoutes on NEXTMAP_REAL_PROJECT', () => {
  it('completes and finds routes', async () => {
    const result = await analyzeRoutes(toPosixPath(realProject!));
    expect(result.config.isNext).toBe(true);
    expect(result.routes).not.toBeNull();
    console.log(`${Object.keys(pages(result.routes!)).length} pages, ${result.diagnostics.length} diagnostics`);
  });
});
