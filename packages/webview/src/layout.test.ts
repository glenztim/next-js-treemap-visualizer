import type { InstanceNode } from '@nextmap/shared';
import { describe, expect, it } from 'vitest';
import { layoutCells, type Cell } from './layout';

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

  it('places children inside their parent, below the label strip', () => {
    const cells = byKey(layoutCells(node('root', 0, [node('child', 10)]), 400, 300));
    const { root, child } = cells;
    expect(child!.y).toBeGreaterThanOrEqual(root!.y + 20);
    expect(child!.x).toBeGreaterThan(root!.x);
    expect(child!.x + child!.width).toBeLessThan(root!.x + root!.width);
  });

  it("reserves room for a parent's own code without drawing a cell for it", () => {
    const withOwnCode = byKey(layoutCells(node('root', 100, [node('child', 100)]), 800, 600));
    const without = byKey(layoutCells(node('root', 0, [node('child', 100)]), 800, 600));
    expect(Object.keys(withOwnCode)).toEqual(['root', 'child']);
    expect(area(withOwnCode.child!) / area(without.child!)).toBeCloseTo(0.5, 1);
  });

  it('keeps an empty leaf visible', () => {
    const cells = byKey(layoutCells(node('root', 0, [node('empty', 0), node('one', 1)]), 400, 300));
    expect(area(cells.empty!)).toBeGreaterThan(0);
  });

  it('leaves out cells that are too small to see', () => {
    const cells = layoutCells(node('root', 0, [node('huge', 100000), node('tiny', 1)]), 300, 200);
    expect(cells.map((c) => c.node.key)).toEqual(['root', 'huge']);
  });

  it('does not change the input tree', () => {
    const tree = node('root', 5, [node('a', 1)]);
    layoutCells(tree, 400, 300);
    expect(tree).toEqual(node('root', 5, [node('a', 1)]));
  });
});
