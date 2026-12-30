import type { InstanceNode } from '@nextmap/shared';
import { describe, expect, it } from 'vitest';
import type { Cell } from './layout';
import {
  frameBox,
  highlight,
  indexTree,
  labelShift,
  markId,
  MAX_SCALE,
  panCamera,
  readState,
  revealBox,
  toggleMark,
  arrangeLibraries,
  zoomCamera,
  type Camera,
} from './view';

function node(key: string, children: InstanceNode[] = [], defId?: string): InstanceNode {
  return { key, kind: 'component', name: key, value: 1, children, ...(defId && { defId }) };
}

// root ─ page ─ list ─ card#1
//             └ card#2
const tree = node('root', [node('page', [node('list', [node('a', [], 'Card')]), node('b', [], 'Card')])]);
const index = indexTree(tree);
const size = { width: 800, height: 600 };
const start = readState(undefined);

describe('uses', () => {
  it('counts how often each component is used', () => {
    expect(index.uses.get('Card')).toBe(2);
  });
});

/** A stand-in layout: one box holding two halves, all stretched with the scale. */
const layout = (scale: number): Cell[] => {
  const cell = (key: string, x: number, width: number): Cell => ({
    node: node(key),
    x: x * scale,
    y: 0,
    width: width * scale,
    height: 600 * scale,
    depth: 0,
    isLeaf: true,
  });
  return [cell('all', 0, 800), cell('left', 0, 400), cell('right', 400, 400)];
};

/** Where the point under `at` lies on the unzoomed canvas. */
const under = (camera: Camera, at: { x: number; y: number }) => ({
  x: (at.x - camera.x) / camera.scale,
  y: (at.y - camera.y) / camera.scale,
});

describe('zoomCamera', () => {
  it('keeps the point under the mouse where it is', () => {
    const at = { x: 600, y: 150 };
    const zoomed = zoomCamera(undefined, 2, at, size, layout)!;
    expect(zoomed).toMatchObject({ scale: 2, ...size });
    expect(under(zoomed, at)).toEqual(at);
    expect(under(zoomCamera(zoomed, 1.5, at, size, layout)!, at)).toEqual(at);
  });

  it('is not zoomed at all once back at the start', () => {
    const zoomed = zoomCamera(undefined, 2, { x: 600, y: 150 }, size, layout)!;
    expect(zoomCamera(zoomed, 0.1, { x: 0, y: 0 }, size, layout)).toBeUndefined();
    expect(zoomCamera(undefined, 0.5, { x: 0, y: 0 }, size, layout)).toBeUndefined();
  });

  it('stops at the largest zoom', () => {
    expect(zoomCamera(undefined, 1000, { x: 0, y: 0 }, size, layout)!.scale).toBe(MAX_SCALE);
  });
});

describe('panCamera', () => {
  const zoomed: Camera = { ...size, scale: 2, x: -400, y: -300 };

  it('moves the map with the mouse', () => {
    expect(panCamera(zoomed, 100, -50, size)).toMatchObject({ x: -300, y: -350 });
  });

  it('stops at the edges', () => {
    expect(panCamera(zoomed, 9999, 9999, size)).toMatchObject({ x: 0, y: 0 });
    expect(panCamera(zoomed, -9999, -9999, size)).toMatchObject({ x: -800, y: -600 });
  });

  it('does not move a map that is smaller than the window', () => {
    expect(panCamera(zoomed, -50, 0, { width: 2000, height: 600 }).x).toBe(0);
  });
});

describe('frameBox', () => {
  it('stays unzoomed for a box that already fills one side of the window', () => {
    expect(frameBox(undefined, 'right', size, layout)).toBeUndefined();
  });

  it('zooms until a small box fills the window, and centres it', () => {
    const small = (scale: number): Cell[] => [
      { node: node('k'), x: 600 * scale, y: 450 * scale, width: 100 * scale, height: 75 * scale, depth: 1, isLeaf: true },
    ];
    expect(frameBox(undefined, 'k', size, small)).toMatchObject({ scale: 8, x: -4800, y: -3600 });
  });
});

describe('frameBox on a thin box', () => {
  const strip = (scale: number): Cell[] => [
    { node: node('k'), x: 700 * scale, y: 0, width: 40 * scale, height: 600 * scale, depth: 1, isLeaf: false },
  ];

  it('keeps zooming until it is wide enough to read, and starts at its top', () => {
    // 240 px wide needs 6x; the box is then taller than the window.
    expect(frameBox(undefined, 'k', size, strip)).toMatchObject({ scale: 6, x: -4200 + (800 - 240) / 2, y: 0 });
  });
});

describe('revealBox', () => {
  const zoomed: Camera = { ...size, scale: 2, x: 0, y: 0 };

  it('moves a box that no longer fits in a narrower window back into view', () => {
    // 'left' is 800 wide at 2x, so in 1000 it fits; scrolled half out it is brought back.
    const camera = revealBox({ ...zoomed, x: -600 }, 'left', { width: 1000, height: 1200 }, layout);
    expect(camera.x).toBe(0);
  });

  it('leaves the map alone if the box is already in view', () => {
    const camera = { ...zoomed, x: -100 };
    expect(revealBox(camera, 'all', { width: 400, height: 600 }, layout)).toEqual(camera);
  });
});

describe('labelShift', () => {
  const box = (isLeaf: boolean): Cell => ({ node: tree, x: 100, y: 100, width: 500, height: 400, depth: 1, isLeaf });

  it('is zero for a box whose corner can be seen', () => {
    expect(labelShift(box(true), { x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
  });

  it('keeps the name in view when the corner is outside the window', () => {
    expect(labelShift(box(true), { x: -250, y: -180 })).toEqual({ x: 150, y: 80 });
  });

  it('only slides a parent sideways, so its name does not land on its children', () => {
    expect(labelShift(box(false), { x: -250, y: -180 })).toEqual({ x: 150, y: 0 });
  });

  it('never leaves the box', () => {
    expect(labelShift(box(true), { x: -9999, y: -9999 })).toEqual({ x: 452, y: 384 });
  });
});

describe('arrangeLibraries', () => {
  const library = (key: string, children: InstanceNode[] = [], passedIn = false): InstanceNode => ({
    ...node(key, children),
    kind: 'external',
    ...(passedIn && { passedIn }),
  });
  const passed = (key: string): InstanceNode => ({ ...node(key), passedIn: true });
  // root ─ card ─ icon, title
  //      └ map ─ source ─ layer
  const input = node('root', [
    node('card', [library('icon'), node('title')]),
    library('map', [library('source', [passed('layer')], true)]),
  ]);
  const shape = (tree: InstanceNode): unknown =>
    tree.children.map((c) => (c.children.length ? { [c.key]: shape(c) } : c.key));

  it('leaves the tree alone when libraries are nested', () => {
    expect(arrangeLibraries(input, 'nested')).toBe(input);
  });

  it('puts what a library box holds beside it', () => {
    expect(shape(arrangeLibraries(input, 'flat'))).toEqual([{ card: ['icon', 'title'] }, 'map', 'source', 'layer']);
  });

  it('takes out the library boxes, but keeps what was inside them', () => {
    expect(shape(arrangeLibraries(input, 'hidden'))).toEqual([{ card: ['title'] }, 'layer']);
  });

  it('only calls a moved box passed in if a box of your own code still wraps it', () => {
    expect(arrangeLibraries(input, 'hidden').children[1]?.passedIn).toBeUndefined();
    // <Card><Kit><Title /></Kit></Card>: the title is still passed into the card.
    const wrapped = node('root', [node('card', [library('kit', [passed('title')], true)])]);
    expect(arrangeLibraries(wrapped, 'hidden').children[0]?.children[0]?.passedIn).toBe(true);
  });

  it('does not change the input', () => {
    arrangeLibraries(input, 'hidden');
    expect(input.children[1]?.children[0]?.children[0]?.passedIn).toBe(true);
  });
});

describe('highlight', () => {
  it('picks every use of the hovered component, and dims the rest', () => {
    const { hits, dimmed } = highlight(index, 'a');
    expect([...hits].sort()).toEqual(['a', 'b']);
    expect([...dimmed].sort()).toEqual(['list', 'page', 'root']);
  });

  it('does not dim what stands inside a hit', () => {
    const inside = indexTree(node('root', [node('x', [node('child')], 'C'), node('y', [], 'C'), node('z')]));
    expect([...highlight(inside, 'x').dimmed].sort()).toEqual(['root', 'z']);
  });

  it('only outlines something used once', () => {
    const { hits, dimmed } = highlight(index, 'list');
    expect([...hits]).toEqual(['list']);
    expect(dimmed.size).toBe(0);
  });

  it('does nothing without a hovered box', () => {
    expect(highlight(index, undefined).hits.size).toBe(0);
  });
});

describe('marks', () => {
  it('belong to the component, else the file, else the box itself', () => {
    expect(markId(node('k', [], 'Card'))).toBe('Card');
    expect(markId({ ...node('k'), file: 'app/api/route.ts' })).toBe('app/api/route.ts');
    expect(markId(node('app/blog'))).toBe('app/blog');
  });

  it('are toggled', () => {
    const marked = toggleMark(start, 'Card');
    expect(marked.marked).toEqual(['Card']);
    expect(toggleMark(marked, 'Card').marked).toEqual([]);
  });
});

describe('readState', () => {
  it('takes back what was saved', () => {
    const saved = { camera: { ...size, scale: 3, x: -5, y: -6 }, selected: 'a', marked: ['Card'], libraries: 'hidden', detailsHidden: true };
    expect(readState(saved)).toEqual(saved);
  });

  it.each([undefined, null, 'text', { marked: 'Card', camera: { scale: 2 }, selected: 3, libraries: 'sideways' }])(
    'starts fresh from %j',
    (saved) => {
      expect(readState(saved)).toEqual({ marked: [] });
    },
  );
});
