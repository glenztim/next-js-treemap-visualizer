import { buildInstanceTree, MODEL_VERSION, type ComponentInfo, type ProjectModel, type RouteNode } from '@nextmap/shared';
import { describe, expect, it } from 'vitest';
import { describeBox } from './details';
import { indexTree } from './view';

const page = 'app/page.tsx';
const list = 'src/list.tsx';
const card = 'src/card.tsx';
const menu = 'src/menu.tsx';

function component(id: string, renders: ComponentInfo['renders'] = []): ComponentInfo {
  const [file = '', name = ''] = id.split('#');
  const metrics = { loc: 20, functions: 2, hooks: 1, props: 3 };
  return { id, name, file, kind: 'component', exportKind: 'named', startLine: 5, endLine: 30, metrics, renders };
}

/**
 * Page renders <Card><Link/></Card> and <Menu/>; Menu ("use client") renders <Card/>. Link is from
 * next/link.
 */
function model(): ProjectModel {
  const components = [
    {
      ...component(`${page}#Page`, [
        { target: `${card}#Card`, line: 8 },
        { target: 'next/link#default', line: 9, enclosedBy: 0 },
        { target: `${menu}#Menu`, line: 11 },
      ]),
      exportKind: 'default' as const,
    },
    component(`${menu}#Menu`, [{ target: `${card}#Card`, line: 7 }]),
    component(`${card}#Card`),
    {
      ...component('next/link#default'),
      name: 'Link',
      file: 'next/link',
      kind: 'framework' as const,
    },
  ];
  const root: RouteNode = {
    id: 'app',
    segment: '',
    info: { kind: 'static', urlPart: null },
    urlPath: '/',
    files: [
      { kind: 'page', file: page },
      { kind: 'icon', file: 'app/icon.svg' },
    ],
    children: [],
  };
  const file = (id: string, directive?: 'use client') => ({
    id,
    boundary: 'server' as const,
    boundaryReason: 'none' as const,
    ...(directive && { directive }),
    loc: 40,
    components: components.filter((c) => c.file === id).map((c) => c.id),
  });
  return {
    version: MODEL_VERSION,
    name: 'test',
    routes: root,
    files: { [page]: file(page), [card]: file(card), [menu]: file(menu, 'use client'), [list]: file(list) },
    components: Object.fromEntries(components.map((c) => [c.id, c])),
    diagnostics: [],
  };
}

const input = model();
const index = indexTree(buildInstanceTree(input));
const nodes = [...index.nodes.values()].map((entry) => entry.node);
const keyOf = (name: string, runsOn?: 'server' | 'client') =>
  nodes.find((n) => n.name === name && (!runsOn || n.runsOn === runsOn))!.key;
const describeNamed = (name: string, runsOn?: 'server' | 'client') => describeBox(input, index, keyOf(name, runsOn))!;
const fact = (details: ReturnType<typeof describeNamed>, label: string) => details.facts.find((f) => f[0] === label)?.[1];

describe('describeBox', () => {
  it('says nothing without a box', () => {
    expect(describeBox(input, index, undefined)).toBeUndefined();
    expect(describeBox(input, index, 'gone')).toBeUndefined();
  });

  it('names a component, where it is defined and how big it is', () => {
    const details = describeNamed('Card', 'server');
    expect(details).toMatchObject({ title: 'Card', kind: 'Application component', location: { file: card, line: 5 } });
    expect(fact(details, 'Size')).toBe('20 lines · 1 hook · 2 functions inside · 3 props');
  });

  it('lists every tag that writes it, and marks the one behind this box', () => {
    const { list: places } = describeNamed('Card', 'client');
    expect(places?.heading).toBe('Written in 2 places');
    expect(places?.links).toEqual([
      { label: 'Page', file: page, line: 8, current: false },
      { label: 'Menu', file: menu, line: 7, current: true },
    ]);
  });

  it('says which side it runs on, also when another box of it is on the other', () => {
    expect(fact(describeNamed('Card', 'server'), 'Runs on')).toBe(
      'The server. Elsewhere on the map it is also client code.',
    );
    expect(fact(describeNamed('Menu'), 'Runs on')).toBe('Client code: sent to the browser. "use client" starts here.');
  });

  it('explains a passed-in box', () => {
    expect(fact(describeNamed('Link'), 'Passed in')).toBe('Written by Page. Card only places it.');
  });

  it('describes a package component without pretending to know its code', () => {
    const details = describeNamed('Link');
    expect(details.kind).toBe('Next.js component from next/link');
    expect(details.location).toBeUndefined();
    expect(fact(details, 'Size')).toBeUndefined();
    expect(fact(details, 'Runs on')).toBe('Not known: packages are not read.');
    expect(details.list?.links).toEqual([{ label: 'Page', file: page, line: 9, current: true }]);
  });

  it('describes a route file by its role and URL', () => {
    const details = describeNamed('page.tsx');
    expect(details).toMatchObject({ kind: 'Page file for /', location: { file: page, line: 1 } });
    expect(details.list).toBeUndefined();
  });

  it('describes a file without a component by its lines only', () => {
    const details = describeNamed('icon.svg');
    expect(details.kind).toBe('Icon file for /');
    expect(details.facts).toEqual([]);
  });

  it('describes a folder with its URL and special files', () => {
    const details = describeBox(input, index, 'app')!;
    expect(details).toMatchObject({ title: 'app', kind: 'Folder', path: 'app' });
    expect(fact(details, 'URL')).toBe('/');
    expect(details.list?.links.map((l) => l.label)).toEqual(['page.tsx', 'icon.svg']);
  });
});
