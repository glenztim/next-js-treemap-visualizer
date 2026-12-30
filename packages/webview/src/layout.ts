// Turns an InstanceNode tree into positioned rectangles. d3-hierarchy only does the math here;
// React draws the result.
import type { InstanceNode } from '@nextmap/shared';
import { hierarchy, treemap, treemapResquarify } from 'd3-hierarchy';
import { isLibrary } from './view';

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

// Padding is in pixels, so every nesting level takes the same absolute space and deep leaves lose
// proportionally more area. Keep these small; the label strip fits one line of 11px text.
const LABEL_STRIP = 16;
const PADDING_INNER = 1;
const PADDING_OUTER = 2;
const MIN_CELL = 4;
/**
 * Which box goes where is decided on a canvas this many times the real size. Padding weighs less
 * there, so boxes that are only visible when zoomed in still get a sensible arrangement.
 */
const ARRANGE_SCALE = 4;

/**
 * A treemap only gives area to leaves. So a parent with code of its own gets an extra `self` leaf
 * that reserves room for it. The webview draws it as the "own code" block (kind 'self').
 * Returns a new tree; the input is not changed.
 */
function withSelfLeaves(node: InstanceNode): InstanceNode {
  if (node.children.length === 0) {
    return node;
  }
  const children = node.children.map(withSelfLeaves);
  // A library box's size is nominal: it has no code of its own to reserve room for.
  if (node.value > 0 && !isLibrary(node)) {
    const { runsOn } = node;
    children.push({ key: `${node.key}/self`, kind: 'self', name: node.name, value: node.value, runsOn, children: [] });
  }
  return { ...node, children };
}

/**
 * A layout that can be zoomed: the returned function gives the cells for a canvas `scale` times the
 * given size, parents before their children (so later cells paint on top). Which box stands next to
 * which is the same at every scale. Zooming only makes room: labels and borders keep their size, and
 * boxes that were too small to see appear.
 */
export function createLayout(tree: InstanceNode, width: number, height: number): (scale: number) => Cell[] {
  if (width <= 0 || height <= 0) {
    return () => [];
  }

  const root = hierarchy(withSelfLeaves(tree), (node) => node.children)
    // Only leaves carry weight; at least 1 so that empty files stay visible.
    .sum((node) => (node.children.length === 0 ? Math.max(node.value, 1) : 0))
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

  const arrange = treemap<InstanceNode>()
    // Aim for squares (d3's default, the golden ratio, leaves more thin strips). "Resquarify" keeps
    // the rows of the first run when run again at another size.
    .tile(treemapResquarify.ratio(1))
    .paddingInner(PADDING_INNER)
    // paddingOuter also sets the top padding, so paddingTop has to come after it.
    .paddingOuter(PADDING_OUTER)
    .paddingTop((d) => (d.children ? LABEL_STRIP : 0))
    .round(true);
  const run = (scale: number) => arrange.size([width * scale, height * scale])(root);
  run(ARRANGE_SCALE);

  return (scale) =>
    run(scale)
      .descendants()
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

/** All visible cells of the unzoomed map. */
export function layoutCells(tree: InstanceNode, width: number, height: number): Cell[] {
  return createLayout(tree, width, height)(1);
}
