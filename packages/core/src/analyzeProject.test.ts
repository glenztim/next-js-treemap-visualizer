import { buildInstanceTree, MODEL_VERSION } from '@nextmap/shared';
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
    expect(model).toMatchObject({ version: MODEL_VERSION, name: 'demo', diagnostics: [] });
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

describe('analyzeProject: components', () => {
  // The shape of a real project: src/app, components outside it, an "@/" alias.
  const layout = [
    `import { Navbar } from "@/components/layout/Navbar";`,
    `import Link from "next/link";`,
    `export default function RootLayout({ children }) {`,
    `  return (`,
    `    <body>`,
    `      <Navbar />`,
    `      <Link href="/">Home</Link>`,
    `      {children}`,
    `    </body>`,
    `  );`,
    `}`,
  ].join('\n');

  async function analyze(files: Record<string, string>) {
    const fs = createMemoryFileSystem({
      '/repo/package.json': packageJson,
      '/repo/tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
      '/repo/src/app/layout.tsx': layout,
      ...files,
    });
    return analyzeProject('/repo', { fs });
  }

  const navbar = 'src/components/layout/Navbar.tsx';

  it('links <Navbar /> in the root layout to the component behind the alias', async () => {
    const model = await analyze({ [`/repo/${navbar}`]: 'export function Navbar() {\n  return <nav />;\n}' });

    expect(model.components['src/app/layout.tsx#RootLayout']).toMatchObject({
      exportKind: 'default',
      renders: [
        { target: `${navbar}#Navbar`, line: 6 },
        { target: 'next/link#default', line: 7 },
      ],
    });
    expect(model.components[`${navbar}#Navbar`]).toMatchObject({
      name: 'Navbar',
      file: navbar,
      kind: 'component',
      exportKind: 'named',
      startLine: 1,
      endLine: 3,
    });
    expect(model.files[navbar]).toMatchObject({ loc: 3, components: [`${navbar}#Navbar`] });
    // A package has no file in the project, so it gets no entry in `files`.
    expect(model.files['next/link']).toBeUndefined();
    expect(model.diagnostics).toEqual([]);
  });

  it('follows relative default imports and renders inside what it finds', async () => {
    const model = await analyze({
      [`/repo/${navbar}`]: "import Menu from './menu';\nexport const Navbar = () => <Menu />;",
      '/repo/src/components/layout/menu/index.jsx': 'export default () => <ul />;',
    });
    const menu = 'src/components/layout/menu/index.jsx#default';
    expect(model.components[`${navbar}#Navbar`]?.renders).toEqual([{ target: menu, line: 2 }]);
    expect(model.components[menu]).toMatchObject({ name: 'index', exportKind: 'default' });
  });

  it('marks which files are server code, client code or both', async () => {
    const component = (name: string, ...lines: string[]) =>
      [...lines, `export function ${name}() { return <div />; }`].join('\n');
    const model = await analyze({
      [`/repo/${navbar}`]: [
        `"use client";`,
        `import { Menu } from "./Menu";`,
        `import { Logo } from "./Logo";`,
        `export function Navbar() { return <><Menu /><Logo /></>; }`,
      ].join('\n'),
      '/repo/src/components/layout/Menu.tsx': component('Menu'),
      '/repo/src/components/layout/Logo.tsx': component('Logo'),
      '/repo/src/app/page.tsx': [
        `import { Logo } from "@/components/layout/Logo";`,
        `export default function Page() { return <Logo />; }`,
      ].join('\n'),
    });
    const boundaries = Object.fromEntries(
      Object.values(model.files).map((f) => [f.id.split('/').pop(), [f.boundary, f.boundaryReason, f.directive]]),
    );
    expect(boundaries).toEqual({
      'layout.tsx': ['server', 'none', undefined],
      'page.tsx': ['server', 'none', undefined],
      'Navbar.tsx': ['client', 'directive', 'use client'],
      'Menu.tsx': ['client', 'inherited', undefined],
      'Logo.tsx': ['shared', 'inherited', undefined],
    });
  });

  describe('next/dynamic', () => {
    const explorer = (loader: string) =>
      [
        `import dynamic from "next/dynamic";`,
        `const MapView = dynamic(${loader}, { ssr: false });`,
        `export function Navbar() { return <MapView />; }`,
      ].join('\n');
    const mapView = 'src/components/layout/MapView.tsx';

    it('links a lazily loaded component, and reads its file', async () => {
      const model = await analyze({
        [`/repo/${navbar}`]: explorer('() => import("./MapView")'),
        [`/repo/${mapView}`]: 'export default function MapView() { return <div />; }',
      });
      expect(model.components[`${navbar}#Navbar`]?.renders).toEqual([{ target: `${mapView}#MapView`, line: 3 }]);
      expect(model.components[`${mapView}#MapView`]).toMatchObject({ exportKind: 'default' });
      expect(model.diagnostics).toEqual([]);
    });

    it('reports a loader whose export it cannot tell', async () => {
      const model = await analyze({
        [`/repo/${navbar}`]: explorer('() => import("./MapView").then(pick)'),
        [`/repo/${mapView}`]: 'export default function MapView() { return <div />; }',
      });
      expect(model.components[`${navbar}#Navbar`]?.renders).toEqual([]);
      expect(model.diagnostics.map((d) => d.code)).toEqual(['link/unresolved-component']);
    });
  });

  describe('wrappers (RenderEdge.enclosedBy)', () => {
    const wrapped = [
      `import { Providers } from "@/components/Providers";`,
      `import { Navbar } from "@/components/layout/Navbar";`,
      `import { ThemeProvider } from "next-themes";`,
      `import { Footer } from "@/components/Footer";`,
      `export default function RootLayout({ children }) {`,
      `  return (`,
      `    <ThemeProvider>`,
      `      <Providers>`,
      `        <div><Navbar /></div>`,
      `        {children}`,
      `      </Providers>`,
      `      <Footer />`,
      `    </ThemeProvider>`,
      `  );`,
      `}`,
    ].join('\n');
    const component = (name: string) => `export function ${name}({ children }) { return <div>{children}</div>; }`;

    it('points a passed-in component at the edge of the component around it', async () => {
      const model = await analyze({
        '/repo/src/app/layout.tsx': wrapped,
        [`/repo/${navbar}`]: component('Navbar'),
        '/repo/src/components/Providers.tsx': component('Providers'),
        '/repo/src/components/Footer.tsx': component('Footer'),
      });
      // The npm ThemeProvider encloses what is written inside it, like any component.
      expect(model.components['src/app/layout.tsx#RootLayout']?.renders).toEqual([
        { target: 'next-themes#ThemeProvider', line: 7 },
        { target: 'src/components/Providers.tsx#Providers', line: 8, enclosedBy: 0 },
        { target: `${navbar}#Navbar`, line: 9, enclosedBy: 1 },
        { target: 'src/components/Footer.tsx#Footer', line: 12, enclosedBy: 0 },
      ]);
    });

    it('walks past tags that cannot enclose anything', async () => {
      const model = await analyze({
        '/repo/src/app/layout.tsx': wrapped.replace('<Navbar />', '<Missing><Navbar /></Missing>'),
        [`/repo/${navbar}`]: component('Navbar'),
        '/repo/src/components/Providers.tsx': component('Providers'),
        '/repo/src/components/Footer.tsx': component('Footer'),
      });
      expect(model.components['src/app/layout.tsx#RootLayout']?.renders[2]).toMatchObject({ enclosedBy: 1 });
    });
  });

  it('gives a tree with the pages inside the layout, next to what the layout renders', async () => {
    const model = await analyze({
      [`/repo/${navbar}`]: 'export function Navbar() { return <nav />; }',
      '/repo/src/app/page.tsx': 'export default function Page() { return <main />; }',
    });
    const [layoutNode, ...others] = buildInstanceTree(model).children;
    expect(others).toEqual([]);
    expect(layoutNode?.name).toBe('layout.tsx');
    expect(layoutNode?.children.map((c) => c.name)).toEqual(['Navbar', 'Link', 'page.tsx']);
  });

  it('does not read files that nobody renders', async () => {
    const model = await analyze({
      [`/repo/${navbar}`]: 'export function Navbar() { return <nav />; }',
      '/repo/scripts/seed.ts': 'export const seed = 1;',
    });
    expect(Object.keys(model.files).sort()).toEqual(['src/app/layout.tsx', navbar]);
  });

  it('reports an import that points nowhere', async () => {
    const model = await analyze({});
    expect(model.diagnostics).toEqual([
      expect.objectContaining({ code: 'link/unresolved-import', file: 'src/app/layout.tsx', line: 6 }),
    ]);
  });

  it('reports an import with no component behind it', async () => {
    const model = await analyze({
      [`/repo/${navbar}`]: 'export const Navbar = 1;',
    });
    expect(model.diagnostics.map((d) => d.code)).toEqual(['link/unresolved-component']);
  });
});
