import type { InstanceNode } from '@nextmap/shared';
import { describe, expect, it } from 'vitest';
import { createLayout, layoutCells, type Cell } from './layout';

function node(key: string, value: number, children: InstanceNode[] = []): InstanceNode {
  return { key, kind: children.length > 0 ? 'route' : 'component', name: key, value, children };
}

const byKey = (cells: Cell[]) => Object.fromEntries(cells.map((c) => [c.node.key, c]));
const area = (c: Cell) => c.width * c.height;

describe('layoutCells', () => {
  it('returns nothing before the container has a size', () => {
    expect(layoutCells(node('root', 0, [node('a', 1)]), 0, 0)).toEqual([]);
  });

  it('gives bigger files bigger rectangles', () => {
    const cells = byKey(layoutCells(node('root', 0, [node('small', 100), node('big', 300)]), 800, 600));
    expect(area(cells.big!) / area(cells.small!)).toBeCloseTo(3, 0);
  });

  it('aims for squares, not strips', () => {
    const files = ['a', 'b', 'c', 'd'].map((key) => node(key, 10));
    const cells = layoutCells(node('root', 0, files), 400, 400).filter((c) => c.isLeaf);
    expect(cells).toHaveLength(4);
    for (const { width, height } of cells) {
      expect(Math.max(width / height, height / width)).toBeLessThan(1.2);
    }
  });

  it('places children inside their parent, below the label strip', () => {
    const cells = byKey(layoutCells(node('root', 0, [node('child', 10)]), 400, 300));
    const { root, child } = cells;
    expect(child!.y).toBeGreaterThanOrEqual(root!.y + 16);
    expect(child!.x).toBeGreaterThan(root!.x);
    expect(child!.x + child!.width).toBeLessThan(root!.x + root!.width);
  });

  it("draws a parent's own code as a 'self' block as big as its lines", () => {
    const withOwnCode = byKey(layoutCells(node('root', 100, [node('child', 100)]), 800, 600));
    const without = byKey(layoutCells(node('root', 0, [node('child', 100)]), 800, 600));
    expect(Object.keys(withOwnCode).sort()).toEqual(['child', 'root', 'root/self']);
    expect(withOwnCode['root/self']).toMatchObject({ isLeaf: true, node: { kind: 'self', value: 100 } });
    expect(area(withOwnCode.child!) / area(without.child!)).toBeCloseTo(0.5, 1);
    expect(area(withOwnCode['root/self']!) / area(withOwnCode.child!)).toBeCloseTo(1, 1);
  });

  it('draws a node without code of its own (a route folder) with no self block', () => {
    const keys = layoutCells(node('root', 0, [node('child', 10)]), 400, 300).map((c) => c.node.key);
    expect(keys).toEqual(['root', 'child']);
  });

  it('keeps an empty leaf visible', () => {
    const cells = byKey(layoutCells(node('root', 0, [node('empty', 0), node('one', 1)]), 400, 300));
    expect(area(cells.empty!)).toBeGreaterThan(0);
  });

  it('leaves out cells that are too small to see', () => {
    const cells = layoutCells(node('root', 0, [node('huge', 100000), node('tiny', 1)]), 300, 200);
    expect(cells.map((c) => c.node.key)).toEqual(['root', 'huge']);
  });

  it('gives a library box no own code: there is none to show', () => {
    const library: InstanceNode = { ...node('root', 5, [node('child', 100)]), kind: 'external' };
    const cells = byKey(layoutCells(library, 800, 600));
    expect(cells['root/self']).toBeUndefined();
    expect(cells['child']).toBeDefined();
  });

  it("colours a parent's own code like the parent", () => {
    const parent: InstanceNode = { ...node('root', 100, [node('child', 100)]), runsOn: 'client' };
    expect(byKey(layoutCells(parent, 800, 600))['root/self']?.node.runsOn).toBe('client');
  });

  it('does not change the input tree', () => {
    const tree = node('root', 5, [node('a', 1)]);
    layoutCells(tree, 400, 300);
    expect(tree).toEqual(node('root', 5, [node('a', 1)]));
  });

  it('shows more when zoomed in, without moving boxes past each other', () => {
    const files = [50000, 900, 700, 400, 5].map((value, i) => node(`f${i}`, value));
    const layout = createLayout(node('root', 0, files), 300, 200);
    const near = byKey(layout(1));
    const close = byKey(layout(16));
    expect(near.f4).toBeUndefined();
    expect(close.f4).toBeDefined();
    for (const a of ['f0', 'f1', 'f2', 'f3']) {
      for (const b of ['f0', 'f1', 'f2', 'f3']) {
        // What is left of or above another box stays there.
        if (near[a]!.x + near[a]!.width <= near[b]!.x) expect(close[a]!.x + close[a]!.width).toBeLessThanOrEqual(close[b]!.x);
        if (near[a]!.y + near[a]!.height <= near[b]!.y) expect(close[a]!.y + close[a]!.height).toBeLessThanOrEqual(close[b]!.y);
      }
    }
  });

  it('keeps the label strip the same height at every zoom', () => {
    const layout = createLayout(node('root', 0, [node('child', 10)]), 400, 300);
    expect(byKey(layout(4)).child!.y).toBe(byKey(layout(1)).child!.y);
  });
});
