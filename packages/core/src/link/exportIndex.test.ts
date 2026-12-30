import { buildInstanceTree } from '@nextmap/shared';
import { describe, expect, it } from 'vitest';
import { createMemoryFileSystem } from '../fs/memoryFileSystem.js';
import { analyzeProject } from '../index.js';

const page = 'app/page.tsx';

/** Analyses a project made of `files` (paths relative to its root). */
async function analyze(files: Record<string, string>) {
  const fs = createMemoryFileSystem({
    '/repo/package.json': JSON.stringify({ name: 'demo', dependencies: { next: '16.0.0' } }),
    ...Object.fromEntries(Object.entries(files).map(([path, text]) => [`/repo/${path}`, text])),
  });
  return analyzeProject('/repo', { fs });
}

/** A page with these import lines that renders these tags. */
function pageWith(imports: string, jsx: string) {
  return `${imports}\nexport default function Page() {\n  return <main>${jsx}</main>;\n}`;
}

/** What the page's default component renders, as component IDs. */
async function renderedByPage(files: Record<string, string>) {
  const model = await analyze(files);
  const component = Object.values(model.components).find((c) => c.file === page && c.exportKind === 'default');
  return {
    targets: component?.renders.map((edge) => edge.target),
    codes: model.diagnostics.map((d) => d.code),
    model,
  };
}

const button = 'export function Button() { return <button />; }';

describe('following names to their component', () => {
  it.each([
    ['export { Button } from', { 'ui/index.ts': "export { Button } from './button';" }],
    ['export * from, two levels', { 'ui/index.ts': "export * from './more';", 'ui/more.ts': "export * from './button';" }],
    ['import, then export', { 'ui/index.ts': "import { Button } from './button';\nexport { Button };" }],
  ])('goes through a barrel: %s', async (_name, barrel: Record<string, string>) => {
    const { targets, codes } = await renderedByPage({
      [page]: pageWith("import { Button } from '../ui';", '<Button />'),
      'ui/button.tsx': button,
      ...barrel,
    });
    expect(targets).toEqual(['ui/button.tsx#Button']);
    expect(codes).toEqual([]);
  });

  it('follows a renamed default re-export', async () => {
    const { targets } = await renderedByPage({
      [page]: pageWith("import { Fancy } from '../ui';", '<Fancy />'),
      'ui/index.ts': "export { default as Fancy } from './fancy';",
      'ui/fancy.tsx': 'export default function Button() { return <button />; }',
    });
    expect(targets).toEqual(['ui/fancy.tsx#Button']);
  });

  it('links several components declared in one file', async () => {
    const { targets, model } = await renderedByPage({
      [page]: pageWith('function Row() {\n  return <Cell />;\n}\nconst Cell = () => <td />;', '<Row /><Row />'),
    });
    expect(targets).toEqual([`${page}#Row`, `${page}#Row`]);
    expect(model.components[`${page}#Row`]?.renders.map((e) => e.target)).toEqual([`${page}#Cell`]);
    const pageNode = buildInstanceTree(model).children[0];
    expect(pageNode?.children.map((c) => [c.name, c.children.map((g) => g.name)])).toEqual([
      ['Row', ['Cell']],
      ['Row', ['Cell']],
    ]);
  });

  describe('<Foo.Bar>', () => {
    const header = 'export function CardHeader() { return <header />; }';
    const card = (...lines: string[]) =>
      ["import { CardHeader } from './header';", 'function Card() { return <div />; }', ...lines].join('\n');

    it.each([
      ['Card.Header = Imported', card('Card.Header = CardHeader;', 'export { Card };')],
      ['Object.assign', card('const Whole = Object.assign(Card, { Header: CardHeader });', 'export { Whole as Card };')],
      ['an object of components', "import { CardHeader } from './header';\nexport const Card = { Header: CardHeader };"],
    ])('finds a part attached with %s', async (_name, source) => {
      const { targets, codes } = await renderedByPage({
        [page]: pageWith("import { Card } from '../ui/card';", '<Card.Header />'),
        'ui/card.tsx': source,
        'ui/header.tsx': header,
      });
      expect(targets).toEqual(['ui/header.tsx#CardHeader']);
      expect(codes).toEqual([]);
    });

    it('finds a part written in place', async () => {
      const { targets } = await renderedByPage({
        [page]: pageWith("import Card from '../ui/card';", '<Card.Footer />'),
        'ui/card.tsx': 'export default function Card() { return <div />; }\nCard.Footer = () => <footer />;',
      });
      expect(targets).toEqual(['ui/card.tsx#Card.Footer']);
    });

    it.each([
      ['import * as', "import * as UI from '../ui';", {}],
      ['export * as', "import { UI } from '../all';", { 'all.ts': "export * as UI from './ui';" }],
    ])('looks into a whole module: %s', async (_name, imports, extra: Record<string, string>) => {
      const { targets } = await renderedByPage({
        [page]: pageWith(imports, '<UI.Button />'),
        'ui/index.ts': "export * from './button';",
        'ui/button.tsx': button,
        ...extra,
      });
      expect(targets).toEqual(['ui/button.tsx#Button']);
    });
  });

  describe('memo and forwardRef', () => {
    it.each([
      ['const X = memo(function)', 'export const Row = memo(function Row() { return <div />; });', 'Row'],
      ['forwardRef around an arrow', 'export const Row = React.forwardRef((props, ref) => <div ref={ref} />);', 'Row'],
      ['both', 'export const Row = memo(forwardRef((props, ref) => <div />));', 'Row'],
      ['memo(Name)', 'function Impl() { return <div />; }\nexport const Row = memo(Impl);', 'Impl'],
    ])('looks through %s', async (_name, source, expected) => {
      const { targets, codes } = await renderedByPage({
        [page]: pageWith("import { Row } from '../row';", '<Row />'),
        'row.tsx': source,
      });
      expect(targets).toEqual([`row.tsx#${expected}`]);
      expect(codes).toEqual([]);
    });

    it.each([
      ['export default memo(Page)', 'function Page() { return <Row />; }\nexport default memo(Page);', 'Page'],
      ['export default memo(function)', 'export default memo(() => <Row />);', 'default'],
    ])('treats %s as the default component of a route file', async (_name, source, name) => {
      const model = await analyze({ [page]: `const Row = () => <div />;\n${source}` });
      expect(model.components[`${page}#${name}`]).toMatchObject({ exportKind: 'default' });
      expect(buildInstanceTree(model).children[0]?.children.map((c) => c.name)).toEqual(['Row']);
    });
  });

  it('follows a wrapper file around next/dynamic', async () => {
    const { targets, codes } = await renderedByPage({
      [page]: pageWith("import Lazy from '../lazy';", '<Lazy />'),
      'lazy.tsx': "import dynamic from 'next/dynamic';\nexport default dynamic(() => import('./ui/button').then((m) => m.Button));",
      'ui/button.tsx': button,
    });
    expect(targets).toEqual(['ui/button.tsx#Button']);
    expect(codes).toEqual([]);
  });

  it('shows the component behind a route file that only passes one on', async () => {
    const model = await analyze({
      [page]: "export { default } from '../views/home';",
      'views/home.tsx': '"use client";\nexport default function Home() { return <div />; }',
    });
    expect(buildInstanceTree(model).children[0]).toMatchObject({
      name: 'page.tsx',
      runsOn: 'server',
      children: [{ name: 'Home', runsOn: 'client', clientBoundary: true }],
    });
    expect(model.diagnostics).toEqual([]);
  });

  describe('components from packages', () => {
    const leaf = async (imports: string, jsx: string) => {
      const { targets, codes, model } = await renderedByPage({ [page]: pageWith(imports, jsx) });
      expect(codes).toEqual([]);
      return { targets, components: model.components };
    };

    it('draws a next/* component as a framework leaf, under the name it is imported as', async () => {
      const { targets, components } = await leaf("import Link from 'next/link';", '<Link href="/">Home</Link>');
      expect(targets).toEqual(['next/link#default']);
      expect(components['next/link#default']).toMatchObject({
        name: 'Link',
        file: 'next/link',
        kind: 'framework',
        exportKind: 'default',
        metrics: { loc: 0 },
        renders: [],
      });
    });

    it('draws any other package as an external leaf, one component for all its uses', async () => {
      const { targets, components } = await leaf("import { Clock as Time } from 'lucide-react';", '<Time /><Time />');
      expect(targets).toEqual(['lucide-react#Clock', 'lucide-react#Clock']);
      expect(components['lucide-react#Clock']).toMatchObject({ name: 'Clock', kind: 'external', exportKind: 'named' });
    });

    it.each([
      ['a part', "import { Dialog } from 'ui-kit';", '<Dialog.Root />', 'ui-kit#Dialog.Root'],
      ['a module', "import * as Scroll from 'scroll';", '<Scroll.Thumb />', 'scroll#Thumb'],
    ])('names %s of a package', async (_name, imports, jsx, id) => {
      expect((await leaf(imports, jsx)).targets).toEqual([id]);
    });

    it.each([
      ['a re-export', "import { Icon } from '../ui';", '<Icon />', 'some-package#Icon'],
      ['`export *`', "import { Star } from '../ui';", '<Star />', 'icon-package#Star'],
      ['a part of a re-export', "import { Menu } from '../ui';", '<Menu.Item />', 'some-package#Menu.Item'],
    ])('finds the package behind %s', async (_name, imports, jsx, id) => {
      const { targets } = await renderedByPage({
        [page]: pageWith(imports, jsx),
        'ui/index.ts': "export { Icon, Menu } from 'some-package';\nexport * from 'icon-package';",
      });
      expect(targets).toEqual([id]);
    });

    it("leaves out React's own tags", async () => {
      const imports = "import * as React from 'react';\nimport { Suspense, Fragment } from 'react';";
      const { targets } = await leaf(imports, '<Suspense><Fragment /><React.Fragment /></Suspense>');
      expect(targets).toEqual([]);
    });

    it('never puts anything inside a package box, but puts them inside project wrappers', async () => {
      const { model } = await renderedByPage({
        [page]: pageWith(
          "import { Card } from '../card';\nimport { Dialog, Icon } from 'kit';",
          '<Card><Dialog><Icon /></Dialog></Card>',
        ),
        'card.tsx': 'export function Card({ children }) { return <div>{children}</div>; }',
      });
      const renders = model.components[`${page}#Page`]?.renders;
      expect(renders?.map((edge) => [edge.target, edge.enclosedBy])).toEqual([
        ['card.tsx#Card', undefined],
        ['kit#Dialog', 0],
        ['kit#Icon', 0],
      ]);
    });
  });

  describe('what it does not draw', () => {
    it.each([
      ['a context provider', "import { Theme } from '../ui';", '<Theme.Provider value={1} />'],
      ['a tag held in a variable', '', '<Chosen />'],
    ])('says nothing about %s', async (_name, imports, jsx) => {
      const { targets, codes } = await renderedByPage({
        [page]: pageWith(imports, jsx),
        'ui/index.ts': 'export const Theme = createContext(1);',
      });
      expect(targets).toEqual([]);
      expect(codes).toEqual([]);
    });

    it('warns about barrels that only point at each other, and stops', async () => {
      const { targets, codes } = await renderedByPage({
        [page]: pageWith("import { Gone } from '../a';", '<Gone />'),
        'a.ts': "export * from './b';",
        'b.ts': "export * from './a';",
      });
      expect(targets).toEqual([]);
      expect(codes).toEqual(['link/unresolved-component']);
    });
  });

  describe('barrels and the server/client boundary', () => {
    const files = {
      [page]: pageWith("import { Plain } from '../ui';\nimport { Panel } from '../panel';", '<Plain /><Panel />'),
      'panel.tsx': '"use client";\nimport { Button } from "./ui";\nexport function Panel() { return <Button />; }',
      'ui/index.ts': "export * from './button';\nexport * from './plain';\nexport * from './unused';",
      'ui/button.tsx': button,
      'ui/plain.tsx': 'export function Plain() { return <div />; }',
      'ui/unused.tsx': 'export function Unused() { return <div />; }',
    };

    it('follows the export that is used, not everything the barrel lists', async () => {
      const model = await analyze(files);
      const sides = Object.fromEntries(Object.values(model.files).map((f) => [f.id, f.boundary]));
      expect(sides).toEqual({
        [page]: 'server',
        'panel.tsx': 'client',
        'ui/index.ts': 'shared',
        'ui/button.tsx': 'client',
        'ui/plain.tsx': 'server',
      });
    });
  });
});
