import { describe, expect, it } from 'vitest';
import { buildInstanceTree, LIBRARY_SIZE, type InstanceNode } from './instanceTree.js';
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

describe('buildInstanceTree: layouts contain what is below them', () => {
  const file = (kind: RouteNode['files'][number]['kind'], path: string) => ({ kind, file: path });

  function withRoutes(routes: RouteNode): ProjectModel {
    return { ...model(), routes, files: {} };
  }

  /** Indented names, one per line: easier to compare than nested objects. */
  function outline(node: InstanceNode, indent = ''): string[] {
    return [indent + node.name, ...node.children.flatMap((child) => outline(child, indent + '  '))];
  }

  it('puts the files and folders a layout wraps inside it', () => {
    const routes = route(
      'app',
      '',
      [
        file('layout', 'app/layout.tsx'),
        file('template', 'app/template.tsx'),
        file('error', 'app/error.tsx'),
        file('loading', 'app/loading.tsx'),
        file('not-found', 'app/not-found.tsx'),
        file('page', 'app/page.tsx'),
      ],
      [route('app/blog', 'blog', [file('page', 'app/blog/page.tsx')])],
    );
    expect(outline(buildInstanceTree(withRoutes(routes)))).toEqual([
      'app',
      '  layout.tsx',
      '    template.tsx',
      '    error.tsx',
      '    loading.tsx',
      '    not-found.tsx',
      '    page.tsx',
      '    blog',
      '      page.tsx',
    ]);
  });

  it('leaves out of the layout what Next.js does not render into it', () => {
    const routes = route(
      'app',
      '',
      [
        file('favicon', 'app/favicon.ico'),
        file('global-error', 'app/global-error.tsx'),
        file('layout', 'app/layout.tsx'),
        file('page', 'app/page.tsx'),
        file('sitemap', 'app/sitemap.ts'),
        file('proxy', 'proxy.ts'),
      ],
      [
        // Only route handlers, two levels down: they never pass through a layout.
        route('app/api', 'api', [], [route('app/api/geo', 'geo', [file('route', 'app/api/geo/route.ts')])]),
      ],
    );
    expect(outline(buildInstanceTree(withRoutes(routes)))).toEqual([
      'app',
      '  favicon.ico',
      '  global-error.tsx',
      '  layout.tsx',
      '    page.tsx',
      '  sitemap.ts',
      '  proxy.ts',
      '  api',
      '    geo',
      '      route.ts',
    ]);
  });

  it('nests layouts, and looks through folders that have none', () => {
    const routes = route(
      'app',
      '',
      [file('layout', 'app/layout.tsx')],
      [
        route(
          'app/(site)',
          '(site)',
          [file('layout', 'app/(site)/layout.tsx')],
          [route('app/(site)/docs', 'docs', [], [route('app/(site)/docs/a', 'a', [file('page', 'app/(site)/docs/a/page.tsx')])])],
        ),
      ],
    );
    expect(outline(buildInstanceTree(withRoutes(routes)))).toEqual([
      'app',
      '  layout.tsx',
      '    (site)',
      '      layout.tsx',
      '        docs',
      '          a',
      '            page.tsx',
    ]);
  });

  it('keeps what the layout itself renders, and its own size', () => {
    const layout = 'src/app/layout.tsx#Layout';
    const nav = 'src/nav.tsx#Navbar';
    const input = withComponents({ [layout]: [nav], [nav]: [] });
    input.routes.files.push({ kind: 'layout', file: 'src/app/layout.tsx' });
    const node = buildInstanceTree(input).children.find((c) => c.name === 'layout.tsx')!;
    expect(node).toMatchObject({ value: 10, defId: layout });
    expect(node.children.map((c) => c.name)).toEqual(['Navbar', 'page.tsx', 'admin']);
  });
});

describe('buildInstanceTree: server and client', () => {
  const page = 'src/app/page.tsx#Page';
  const layout = 'src/app/layout.tsx#Layout';
  const shell = 'src/shell.tsx#Shell';
  const panel = 'src/panel.tsx#Panel';
  const logo = 'src/logo.tsx#Logo';

  /** withComponents() with "use client" on the files of the given components. */
  function client(renders: Record<string, string[]>, ...clients: string[]) {
    const input = withComponents(renders);
    for (const id of clients) {
      input.files[id.split('#')[0]!]!.directive = 'use client';
    }
    return input;
  }

  /** "name: side" for every component instance, with a * where "use client" takes effect. */
  function sides(root: InstanceNode): string[] {
    return flatten(root)
      .filter((n) => n.defId)
      .map((n) => `${n.name}: ${n.runsOn}${n.clientBoundary ? ' *' : ''}`);
  }

  it('is server until "use client", and client for everything rendered from there', () => {
    const input = client({ [page]: [shell], [shell]: [panel], [panel]: [logo], [logo]: [] }, shell, logo);
    expect(sides(buildInstanceTree(input))).toEqual([
      'page.tsx: server',
      'Shell: client *',
      'Panel: client',
      // Its file says "use client" too, but the code is already client code here.
      'Logo: client',
    ]);
  });

  it('follows who writes the tag, not the box: passed-in content stays on the server', () => {
    const input = client({ [page]: [shell, logo], [shell]: [], [logo]: [] }, shell);
    input.components[page]!.renders[1]!.enclosedBy = 0;
    expect(sides(buildInstanceTree(input))).toEqual(['page.tsx: server', 'Shell: client *', 'Logo: server']);
  });

  it('can put one component on the server in one place and on the client in another', () => {
    const input = client({ [page]: [logo, shell], [shell]: [logo], [logo]: [] }, shell);
    expect(sides(buildInstanceTree(input))).toEqual([
      'page.tsx: server',
      'Logo: server',
      'Shell: client *',
      'Logo: client',
    ]);
  });

  it('starts over for what a layout wraps', () => {
    const input = client({ [layout]: [], [page]: [] }, layout);
    input.routes.files.push({ kind: 'layout', file: 'src/app/layout.tsx' });
    expect(sides(buildInstanceTree(input)).slice(0, 2)).toEqual(['layout.tsx: client *', 'page.tsx: server']);
  });

  it('knows that instrumentation-client runs in the browser, and leaves images and folders unmarked', () => {
    const input = model();
    input.routes.files.push({ kind: 'instrumentation-client', file: 'instrumentation-client.ts' });
    input.files['instrumentation-client.ts'] = fileInfo('instrumentation-client.ts', 3);
    const nodes = flatten(buildInstanceTree(input));
    const sideOf = (name: string) => nodes.find((n) => n.name === name)?.runsOn;
    expect(sideOf('instrumentation-client.ts')).toBe('client');
    expect(sideOf('favicon.ico')).toBeUndefined();
    expect(sideOf('src/app')).toBeUndefined();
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

describe('buildInstanceTree: components from packages', () => {
  const page = 'src/app/page.tsx';
  const menu = 'src/menu.tsx';

  /** The page renders next/link and, through a client component, an icon. */
  function withPackages(): ProjectModel {
    const base = withComponents({
      [`${page}#Page`]: ['link#Link', `${menu}#Menu`],
      [`${menu}#Menu`]: ['icons#Icon'],
      'link#Link': [],
      'icons#Icon': [],
    });
    base.components['link#Link'] = { ...base.components['link#Link']!, file: 'next/link', kind: 'framework' };
    base.components['icons#Icon'] = { ...base.components['icons#Icon']!, kind: 'external' };
    delete base.files.link;
    delete base.files.icons;
    base.files[menu] = { ...base.files[menu]!, directive: 'use client' };
    return base;
  }

  const find = (name: string) => flatten(buildInstanceTree(withPackages())).find((node) => node.name === name)!;

  it('gives a package leaf a small size of its own, and says where it is from', () => {
    expect(find('Link')).toMatchObject({ kind: 'framework', from: 'next/link', value: LIBRARY_SIZE, children: [] });
  });

  it('points at the tag in your own file, as there is no file of the package to open', () => {
    expect(find('Link')).toMatchObject({ file: page, line: 4 });
  });

  it('puts what is written inside a package component into its box', () => {
    const input = withPackages();
    // <Link><Menu /></Link>
    input.components[`${page}#Page`]!.renders[1]!.enclosedBy = 0;
    const link = flatten(buildInstanceTree(input)).find((node) => node.name === 'Link')!;
    expect(link.children).toMatchObject([{ name: 'Menu', passedIn: true, runsOn: 'client' }]);
  });

  it('remembers the tag each usage comes from', () => {
    expect(find('Icon').usedAt).toEqual({ by: `${menu}#Menu`, edge: 0 });
    expect(find('page.tsx').usedAt).toBeUndefined();
  });

  it('knows that a package leaf is client code only when client code renders it', () => {
    expect(find('Link').runsOn).toBeUndefined();
    expect(find('Icon').runsOn).toBe('client');
  });
});

