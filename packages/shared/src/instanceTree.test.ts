import { describe, expect, it } from 'vitest';
import { buildInstanceTree, type InstanceNode } from './instanceTree.js';
import { MODEL_VERSION, type ComponentInfo, type FileInfo, type ProjectModel, type RouteNode } from './model.js';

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

/** model() plus components: `renders` maps a component ID to the IDs it renders. */
function withComponents(renders: Record<string, string[]>): ProjectModel {
  const result = model();
  for (const [id, targets] of Object.entries(renders)) {
    const [file = '', name = ''] = id.split('#');
    const info: ComponentInfo = {
      id,
      name,
      file,
      kind: 'component',
      exportKind: file.startsWith('src/app/') ? 'default' : 'named',
      startLine: 3,
      endLine: 12,
      metrics: { loc: 10, functions: 0, hooks: 0, props: 0 },
      renders: targets.map((target, i) => ({ target, line: 4 + i })),
    };
    result.components[id] = info;
    result.files[file] ??= fileInfo(file, 12);
    result.files[file].components.push(id);
  }
  return result;
}

describe('buildInstanceTree: rendered components', () => {
  const page = 'src/app/page.tsx#Page';
  const nav = 'src/nav.tsx#Navbar';
  const logo = 'src/logo.tsx#Logo';
  const pageNode = (input: ProjectModel, maxDepth?: number) =>
    buildInstanceTree(input, { maxDepth }).children[1]!;

  it("sizes a route file by its component's own lines, not by the whole file", () => {
    // The file has 12 lines (fileInfo), the component 10.
    const node = pageNode(withComponents({ [page]: [] }));
    expect(node).toMatchObject({ name: 'page.tsx', value: 10, defId: page });
  });

  it('nests what a route file renders', () => {
    const node = pageNode(withComponents({ [page]: [nav], [nav]: [logo], [logo]: [] }));
    expect(node).toMatchObject({ name: 'page.tsx', value: 10, defId: page });
    expect(node.children).toMatchObject([
      { kind: 'component', name: 'Navbar', value: 10, defId: nav, file: 'src/nav.tsx', line: 3 },
    ]);
    expect(node.children[0]?.children).toMatchObject([{ name: 'Logo', children: [] }]);
  });

  describe('passed-in usages (RenderEdge.enclosedBy)', () => {
    const providers = 'src/providers.tsx#Providers';
    const theme = 'src/theme.tsx#Theme';
    /** page renders [Providers, Navbar, Logo]; Navbar sits in Providers, Logo in Navbar. */
    function nested() {
      const input = withComponents({
        [page]: [providers, nav, logo],
        [providers]: [theme],
        [theme]: [],
        [nav]: [],
        [logo]: [],
      });
      const edges = input.components[page]!.renders;
      edges[1]!.enclosedBy = 0;
      edges[2]!.enclosedBy = 1;
      return input;
    }

    it('puts a passed-in usage inside the wrapper and marks it, after what the wrapper renders', () => {
      const node = pageNode(nested());
      expect(node.children.map((c) => c.name)).toEqual(['Providers']);
      const wrapper = node.children[0]!;
      expect(wrapper.passedIn).toBeUndefined();
      expect(wrapper.children).toMatchObject([
        { name: 'Theme' },
        { name: 'Navbar', passedIn: true, defId: nav },
      ]);
      expect(wrapper.children[0]?.passedIn).toBeUndefined();
    });

    it('nests several levels', () => {
      const navbar = pageNode(nested()).children[0]!.children[1]!;
      expect(navbar.children).toMatchObject([{ name: 'Logo', passedIn: true }]);
    });

    it('unfolds a passed-in usage from the component that renders it', () => {
      const input = nested();
      // Navbar renders Providers itself. Providers is not Navbar's ancestor in the render graph
      // (page is), so this is not a cycle even though Navbar sits inside a Providers instance.
      input.components[nav]!.renders = [{ target: providers, line: 5 }];
      const navbar = pageNode(input).children[0]!.children[1]!;
      // Navbar's own child first, then the passed-in Logo.
      expect(navbar.children).toMatchObject([{ name: 'Providers' }, { name: 'Logo', passedIn: true }]);
      expect(navbar.children[0]?.passedIn).toBeUndefined();
      expect(navbar.truncated).toBeUndefined();
    });

    it('falls back to the next enclosing usage if the nearest one was cut off', () => {
      // page renders [Providers, page (a cycle, so cut), Logo]; Logo sits in the cut usage, which
      // sits in Providers. Logo should land in Providers.
      const input = withComponents({ [page]: [providers, page, logo], [providers]: [], [logo]: [] });
      const edges = input.components[page]!.renders;
      edges[1]!.enclosedBy = 0;
      edges[2]!.enclosedBy = 1;
      const node = pageNode(input);
      expect(node.truncated).toBe(true);
      expect(node.children.map((c) => c.name)).toEqual(['Providers']);
      expect(node.children[0]?.children).toMatchObject([{ name: 'Logo', passedIn: true }]);
    });

    it('keeps a usage at the top if its enclosing edge points nowhere', () => {
      const input = nested();
      input.components[page]!.renders[1]!.enclosedBy = 7;
      expect(pageNode(input).children.map((c) => c.name)).toEqual(['Providers', 'Navbar']);
      expect(pageNode(input).children[1]?.passedIn).toBeUndefined();
    });

    it('uses unique keys', () => {
      const keys = flatten(buildInstanceTree(nested())).map((n) => n.key);
      expect(new Set(keys).size).toBe(keys.length);
    });
  });

  it('makes one instance per usage, with a shared defId and unique keys', () => {
    const root = buildInstanceTree(withComponents({ [page]: [logo, logo], [logo]: [] }));
    const logos = flatten(root).filter((n) => n.defId === logo);
    expect(logos).toHaveLength(2);
    expect(new Set(flatten(root).map((n) => n.key)).size).toBe(flatten(root).length);
  });

  it('stops at a cycle and says so', () => {
    const node = pageNode(withComponents({ [page]: [nav], [nav]: [logo], [logo]: [nav] }));
    const last = node.children[0]?.children[0];
    expect(last).toMatchObject({ name: 'Logo', children: [], truncated: true });
    expect(node.truncated).toBeUndefined();
  });

  it('stops at maxDepth', () => {
    const node = pageNode(withComponents({ [page]: [nav], [nav]: [logo], [logo]: [] }), 1);
    expect(node.children[0]).toMatchObject({ name: 'Navbar', children: [], truncated: true });
  });

  it('caps the total number of instances', () => {
    // Each level renders the next one twice: 2^15 instances without a cap.
    const renders: Record<string, string[]> = { [page]: ['src/c.tsx#C0', 'src/c.tsx#C0'] };
    for (let i = 0; i < 15; i++) {
      renders[`src/c.tsx#C${i}`] = i < 14 ? [`src/c.tsx#C${i + 1}`, `src/c.tsx#C${i + 1}`] : [];
    }
    const nodes = flatten(buildInstanceTree(withComponents(renders)));
    expect(nodes.filter((n) => n.defId?.startsWith('src/c.tsx'))).toHaveLength(5000);
    expect(nodes.some((n) => n.truncated)).toBe(true);
  });
});
