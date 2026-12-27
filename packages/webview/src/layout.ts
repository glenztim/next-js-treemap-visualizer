// Turns an InstanceNode tree into positioned rectangles. d3-hierarchy only does the math here;
// React draws the result.
import type { InstanceNode } from '@nextmap/shared';
import { hierarchy, treemap, treemapSquarify } from 'd3-hierarchy';

export interface Cell {
  node: InstanceNode;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  /** A parent only has its label strip and border to show; a leaf has its whole area. */
  isLeaf: boolean;
}

const LABEL_STRIP = 20;
const MIN_CELL = 4;

/**
 * A treemap only gives area to leaves. So a parent with code of its own gets an extra `self` leaf
 * that reserves room for it. Returns a new tree; the input is not changed.
 */
function withSelfLeaves(node: InstanceNode): InstanceNode {
  if (node.children.length === 0) {
    return node;
  }
  const children = node.children.map(withSelfLeaves);
  if (node.value > 0) {
    children.push({ key: `${node.key}/self`, kind: 'self', name: node.name, value: node.value, children: [] });
  }
  return { ...node, children };
}

/** All visible cells, parents before their children (so later cells paint on top). */
export function layoutCells(tree: InstanceNode, width: number, height: number): Cell[] {
  if (width <= 0 || height <= 0) {
    return [];
  }

  const root = hierarchy(withSelfLeaves(tree), (node) => node.children)
    // Only leaves carry weight; at least 1 so that empty files stay visible.
    .sum((node) => (node.children.length === 0 ? Math.max(node.value, 1) : 0))
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

  const positioned = treemap<InstanceNode>()
    .tile(treemapSquarify)
    .size([width, height])
    .paddingInner(2)
    // paddingOuter also sets the top padding, so paddingTop has to come after it.
    .paddingOuter(3)
    .paddingTop((d) => (d.children ? LABEL_STRIP : 0))
    .round(true)(root);

  return positioned
    .descendants()
    .filter((d) => d.data.kind !== 'self')
    .map((d) => ({
      node: d.data,
      x: d.x0,
      y: d.y0,
      width: d.x1 - d.x0,
      height: d.y1 - d.y0,
      depth: d.depth,
      isLeaf: !d.children,
    }))
    .filter((cell) => cell.width >= MIN_CELL && cell.height >= MIN_CELL);
}
