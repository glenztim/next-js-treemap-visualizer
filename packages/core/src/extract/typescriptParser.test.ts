import { describe, expect, it } from 'vitest';
import { createTypeScriptParser } from './typescriptParser.js';

const parse = (text: string, file = 'app/layout.tsx') => createTypeScriptParser().parse(file, text);

describe('typescript parser: imports and exports', () => {
  it('records default, named and renamed imports, but no type imports', () => {
    const facts = parse(
      [
        `import Footer from './footer';`,
        `import { Navbar, Logo as Brand, type Props } from '@/components/nav';`,
        `import type { Metadata } from 'next';`,
        `import './globals.css';`,
      ].join('\n'),
    );
    expect(facts.imports).toEqual([
      { local: 'Footer', imported: 'default', specifier: './footer' },
      { local: 'Navbar', imported: 'Navbar', specifier: '@/components/nav' },
      { local: 'Brand', imported: 'Logo', specifier: '@/components/nav' },
    ]);
  });

  it.each([
    ['export function Nav() {}', [{ exported: 'Nav', local: 'Nav' }]],
    ['export const Nav = () => null;', [{ exported: 'Nav', local: 'Nav' }]],
    ['export default function Nav() {}', [{ exported: 'default', local: 'Nav' }]],
    ['export default function () {}', [{ exported: 'default', local: 'default' }]],
    ['const Nav = () => null; export default Nav;', [{ exported: 'default', local: 'Nav' }]],
    ['export default () => null;', [{ exported: 'default', local: 'default' }]],
    ['function Nav() {} export { Nav as Menu };', [{ exported: 'Menu', local: 'Nav' }]],
  ])('reads the exports of %s', (text, expected) => {
    expect(parse(text).exports).toEqual(expected);
  });
});

describe('typescript parser: directives', () => {
  it.each([
    ['"use client";\nexport default function A() {}', 'use client'],
    ["'use client'\nimport x from './x';", 'use client'],
    ['// A comment first.\n"use server";', 'use server'],
    ['"use strict";\n"use client";', 'use client'],
  ])('reads the directive of %j', (text, expected) => {
    expect(parse(text).directive).toBe(expected);
  });

  it.each([
    'export default function A() {}',
    'import x from "./x";\n"use client";',
    'export function save() {\n  "use server";\n}',
  ])('finds no file directive in %j', (text) => {
    expect(parse(text).directive).toBeUndefined();
  });
});

describe('typescript parser: next/dynamic', () => {
  /** The imports of a file that declares `Lazy` as `value`, without the next/dynamic import itself. */
  const lazy = (value: string, local = 'dynamic') =>
    parse(`import ${local} from 'next/dynamic';\nconst Lazy = ${value};`).imports.slice(1);

  it.each([
    ["dynamic(() => import('./map'))", 'default'],
    ["dynamic(() => import('./map'), { ssr: false })", 'default'],
    ["dynamic(async () => await import('./map'))", 'default'],
    ["dynamic(() => { return import('./map'); })", 'default'],
    ["dynamic(() => import('./map').then((m) => m.Map))", 'Map'],
    ["dynamic(() => import('./map').then((m) => ({ default: m.Map })))", 'Map'],
    ["dynamic(() => import('./map').then(({ Map }) => Map))", 'Map'],
    ["dynamic(() => import('./map').then(({ Map: View }) => View))", 'Map'],
  ])('reads %s as an import', (value, imported) => {
    expect(lazy(value)).toEqual([{ local: 'Lazy', imported, specifier: './map' }]);
  });

  it('leaves the export open if it cannot tell which one `.then` picks', () => {
    expect(lazy("dynamic(() => import('./map').then(pick))")).toEqual([{ local: 'Lazy', specifier: './map' }]);
  });

  it('knows next/dynamic under another local name', () => {
    expect(lazy("nextDynamic(() => import('./map'))", 'nextDynamic')).toHaveLength(1);
  });

  it.each([
    "other(() => import('./map'))",
    'dynamic(() => import(path))',
    'dynamic(load)',
    "import('./map')",
  ])('ignores %s', (value) => {
    expect(lazy(value)).toEqual([]);
  });

  it('ignores a `dynamic` that is not from next/dynamic', () => {
    const facts = parse("import dynamic from './dynamic';\nconst Lazy = dynamic(() => import('./map'));");
    expect(facts.imports).toHaveLength(1);
  });
});

describe('typescript parser: components', () => {
  it('finds the JSX tags a component uses, without DOM elements', () => {
    const [layout] = parse(
      [
        `export default function RootLayout({ children }) {`,
        `  return (`,
        `    <html>`,
        `      <Navbar />`,
        `      <Theme.Provider>{children}</Theme.Provider>`,
        `    </html>`,
        `  );`,
        `}`,
      ].join('\n'),
    ).components;
    expect(layout).toMatchObject({
      name: 'RootLayout',
      startLine: 1,
      endLine: 8,
      jsx: [
        { tag: 'Navbar', line: 4 },
        { tag: 'Theme.Provider', line: 5 },
      ],
    });
  });

  it('notes which component tag a tag stands inside, skipping DOM elements and fragments', () => {
    const [layout] = parse(
      [
        `export default function RootLayout({ children }) {`,
        `  return (`,
        `    <html>`,
        `      <Providers>`,
        `        <div><Navbar /></div>`,
        `        <>{children}</>`,
        `      </Providers>`,
        `      <Footer />`,
        `      <Shell sidebar={<Menu />} />`,
        `    </html>`,
        `  );`,
        `}`,
      ].join('\n'),
    ).components;
    expect(layout?.jsx).toEqual([
      { tag: 'Providers', line: 4 },
      { tag: 'Navbar', line: 5, parent: 0 },
      { tag: 'Footer', line: 8 },
      { tag: 'Shell', line: 9 },
      { tag: 'Menu', line: 9, parent: 3 },
    ]);
  });

  it('counts lines, nested functions, hooks and destructured props', () => {
    const [list] = parse(
      [
        `export function List({ items, title }) {`,
        `  const [open] = React.useState(false);`,
        ``,
        `  const ref = useRef(null);`,
        `  return <ul title={title}>{items.map((item) => <li key={item}>{item}</li>)}</ul>;`,
        `}`,
      ].join('\n'),
    ).components;
    expect(list?.metrics).toEqual({ loc: 5, functions: 1, hooks: 2, props: 2 });
  });

  it('ignores functions that are not components', () => {
    const facts = parse(
      [
        `export function formatTitle(t) { return t; }`,
        `function helper() { return <b />; }`,
        `export const Card = () => <div />;`,
      ].join('\n'),
      'app/card.tsx',
    );
    expect(facts.components.map((c) => c.name)).toEqual(['Card']);
  });

  it('counts a default export without JSX in a .tsx file, but not in a .ts file', () => {
    const text = 'export default function Passthrough({ children }) { return children; }';
    expect(parse(text, 'app/layout.tsx').components).toHaveLength(1);
    expect(parse(text, 'proxy.ts').components).toEqual([]);
  });

  // Found on a real project: shadcn's Badge builds its element through a hook.
  it('counts a capitalized function without JSX in a .tsx file', () => {
    const text = "function Badge(props) { return useRender({ defaultTagName: 'span', props }); }";
    expect(parse(text, 'components/badge.tsx').components.map((c) => c.name)).toEqual(['Badge']);
    expect(parse(text, 'lib/badge.ts').components).toEqual([]);
  });

  it('does not fail on broken code', () => {
    expect(() => parse('export default function ( {{{ <')).not.toThrow();
  });
});
