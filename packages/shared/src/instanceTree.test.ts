import { describe, expect, it } from 'vitest';
import { buildInstanceTree, type InstanceNode } from './instanceTree.js';
import { MODEL_VERSION, type FileInfo, type ProjectModel, type RouteNode } from './model.js';

function route(id: string, segment: string, files: RouteNode['files'], children: RouteNode[] = []): RouteNode {
  return {
    id,
    segment,
    info: { kind: 'static', urlPart: segment || null },
    urlPath: '/' + segment,
    files,
    children,
  };
}

function fileInfo(id: string, loc: number): FileInfo {
  return { id, loc, boundary: 'server', boundaryReason: 'none', components: [] };
}

function model(): ProjectModel {
  return {
    version: MODEL_VERSION,
    name: 'demo',
    routes: route(
      'src/app',
      '',
      [
        { kind: 'favicon', file: 'src/app/favicon.ico' },
        { kind: 'page', file: 'src/app/page.tsx' },
      ],
      [
        route('src/app/admin', 'admin', [
          { kind: 'page', file: 'src/app/admin/page.admin.tsx', conditional: true },
        ]),
      ],
    ),
    files: {
      'src/app/page.tsx': fileInfo('src/app/page.tsx', 12),
      'src/app/admin/page.admin.tsx': fileInfo('src/app/admin/page.admin.tsx', 30),
    },
    components: {},
    diagnostics: [],
  };
}

/** The node and everything below it, parents first. */
function flatten(node: InstanceNode): InstanceNode[] {
  return [node, ...node.children.flatMap(flatten)];
}

describe('buildInstanceTree (step 1: routes and files)', () => {
  it('names the root after the app directory', () => {
    const root = buildInstanceTree(model());
    expect(root).toMatchObject({ kind: 'route', name: 'src/app', value: 0 });
    expect(root.file).toBeUndefined();
  });

  it('lists file leaves first, then child routes, in model order', () => {
    const root = buildInstanceTree(model());
    expect(root.children.map((c) => [c.kind, c.name])).toEqual([
      ['component', 'favicon.ico'],
      ['component', 'page.tsx'],
      ['route', 'admin'],
    ]);
  });

  it('sizes a file leaf by its lines and points at line 1', () => {
    const page = buildInstanceTree(model()).children[1];
    expect(page).toMatchObject({ file: 'src/app/page.tsx', line: 1, value: 12, children: [] });
    expect(page?.conditional).toBeUndefined();
  });

  it('gives a file without line information the value 0', () => {
    expect(buildInstanceTree(model()).children[0]?.value).toBe(0);
  });

  it('passes `conditional` through', () => {
    const admin = buildInstanceTree(model()).children[2];
    expect(admin?.children[0]).toMatchObject({ conditional: true, value: 30 });
  });

  it('uses unique keys', () => {
    const keys = flatten(buildInstanceTree(model())).map((n) => n.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('does not change the model', () => {
    const input = model();
    buildInstanceTree(input);
    expect(input).toEqual(model());
  });
});
