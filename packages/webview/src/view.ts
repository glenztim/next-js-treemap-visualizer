// What the user is looking at: zoom, the clicked box and marks. Plain functions, no React.
import type { InstanceNode } from '@nextmap/shared';
import type { Cell } from './layout';

export interface Size {
  width: number;
  height: number;
}

/**
 * Where a zoomed map is looked at from. `width` and `height` are the size the layout was made for:
 * it stays at that size while zoomed, so that resizing the window moves nothing around. `x` and `y`
 * say where the canvas's top left corner is, seen from the map's.
 */
export interface Camera extends Size {
  scale: number;
  x: number;
  y: number;
}

export const MAX_SCALE = 16;

export interface ViewState {
  /** Set while zoomed. */
  camera?: Camera;
  /** Key of the box clicked last. */
  selected?: string;
  /** What is marked, see markId(). */
  marked: string[];
  /** How boxes of package components are shown. Absent means 'nested'. */
  libraries?: Exclude<LibraryMode, 'nested'>;
  /** Set when the details panel has been closed. */
  detailsHidden?: boolean;
}

/**
 * 'nested': a package component's box holds what is written inside it, as in the code. 'flat': that
 * stands beside the box instead, which saves a level. 'hidden': no boxes for package components.
 */
export type LibraryMode = 'nested' | 'flat' | 'hidden';

export function isLibrary(node: InstanceNode): boolean {
  return node.kind === 'framework' || node.kind === 'external';
}

/**
 * The tree as the library setting wants it. Only boxes of package components are taken apart; what
 * they hold moves up, never off the map. Does not change the input.
 */
export function arrangeLibraries(node: InstanceNode, mode: LibraryMode): InstanceNode {
  if (mode === 'nested') {
    return node;
  }
  const children = node.children.flatMap((child) => {
    const arranged = arrangeLibraries(child, mode);
    if (!isLibrary(child)) {
      return [arranged];
    }
    // What the box held is now wrapped by whatever wraps the box itself, if anything does.
    const moved = arranged.children.map((inner) => ({ ...inner, passedIn: child.passedIn }));
    return mode === 'flat' ? [{ ...arranged, children: [] }, ...moved] : moved;
  });
  return { ...node, children };
}

export interface TreeIndex {
  root: InstanceNode;
  nodes: Map<string, { node: InstanceNode; parent?: string }>;
  /** How many instances each component has. */
  uses: Map<string, number>;
}

export function indexTree(root: InstanceNode): TreeIndex {
  const index: TreeIndex = { root, nodes: new Map(), uses: new Map() };
  const visit = (node: InstanceNode, parent?: string) => {
    index.nodes.set(node.key, { node, parent });
    if (node.defId) {
      index.uses.set(node.defId, (index.uses.get(node.defId) ?? 0) + 1);
    }
    node.children.forEach((child) => visit(child, node.key));
  };
  visit(root);
  return index;
}

export interface Point {
  x: number;
  y: number;
}

/** The layout for a canvas `scale` times the size it was made for (see createLayout). */
export type LayoutAt = (scale: number) => Cell[];

const clampScale = (scale: number) => Math.min(Math.max(scale, 1), MAX_SCALE);

/** Keeps the map covered: no empty space to the left of or above the canvas, or beyond its end. */
export function clampCamera(camera: Camera, viewport: Size): Camera {
  const x = Math.min(0, Math.max(camera.x, viewport.width - camera.width * camera.scale));
  const y = Math.min(0, Math.max(camera.y, viewport.height - camera.height * camera.scale));
  // + 0 turns -0 into 0.
  return { ...camera, x: Math.round(x) + 0, y: Math.round(y) + 0 };
}

export function panCamera(camera: Camera, dx: number, dy: number, viewport: Size): Camera {
  const from = clampCamera(camera, viewport);
  return clampCamera({ ...from, x: from.x + dx, y: from.y + dy }, viewport);
}

/**
 * Zooms by `factor`, keeping what is under `point` (seen from the map's corner) where it is.
 * No camera, given or returned, means not zoomed.
 */
export function zoomCamera(
  camera: Camera | undefined,
  factor: number,
  point: Point,
  viewport: Size,
  layout: LayoutAt,
): Camera | undefined {
  const from = camera ? clampCamera(camera, viewport) : { ...viewport, scale: 1, x: 0, y: 0 };
  const scale = clampScale(from.scale * factor);
  if (scale <= 1.001) {
    return undefined;
  }

  // Padding does not grow with the zoom, so a point cannot simply be multiplied. Instead: find the
  // innermost box under the mouse and put the same spot of that box under the mouse again.
  const px = point.x - from.x;
  const py = point.y - from.y;
  const before = layout(from.scale).findLast(
    (c) => px >= c.x && px < c.x + c.width && py >= c.y && py < c.y + c.height,
  );
  const after = before && layout(scale).find((c) => c.node.key === before.node.key);
  const nx = after ? after.x + ((px - before.x) / before.width) * after.width : (px / from.scale) * scale;
  const ny = after ? after.y + ((py - before.y) / before.height) * after.height : (py / from.scale) * scale;

  return clampCamera({ ...from, scale, x: point.x - nx, y: point.y - ny }, viewport);
}

/** "Zoom to this" makes a box at least this big, so that a thin one gets readable. */
const READABLE = { width: 240, height: 160 };

/**
 * Zooms and moves so that the box `key` fills the map. A very thin box is zoomed further, until it
 * is readable; it then runs out of the window and can be dragged along.
 */
export function frameBox(
  camera: Camera | undefined,
  key: string,
  viewport: Size,
  layout: LayoutAt,
): Camera | undefined {
  const from = camera ?? { ...viewport, scale: 1, x: 0, y: 0 };
  const boxAt = (scale: number) => layout(scale).find((c) => c.node.key === key);
  let scale = from.scale;
  // A few rounds, because a box does not grow exactly in step with the zoom.
  for (let round = 0; round < 6; round++) {
    const box = boxAt(scale);
    if (!box) {
      return camera;
    }
    const fit = Math.min(viewport.width / box.width, viewport.height / box.height);
    const readable = Math.max(
      Math.min(READABLE.width, viewport.width) / box.width,
      Math.min(READABLE.height, viewport.height) / box.height,
    );
    scale = clampScale(scale * Math.max(fit, readable));
  }
  const box = boxAt(scale);
  if (!box || scale <= 1.001) {
    return undefined;
  }
  /** Centred; a box larger than the window starts at its left or top edge. */
  const place = (start: number, length: number, space: number) =>
    length > space ? -start : space / 2 - (start + length / 2);
  const x = place(box.x, box.width, viewport.width);
  const y = place(box.y, box.height, viewport.height);
  return clampCamera({ ...from, scale, x, y }, viewport);
}

/** true if any part of the box `key` can be seen. */
export function isInView(camera: Camera, key: string, viewport: Size, layout: LayoutAt): boolean {
  const { x, y, scale } = clampCamera(camera, viewport);
  const box = layout(scale).find((c) => c.node.key === key);
  return (
    !!box &&
    box.x + x < viewport.width &&
    box.x + box.width + x > 0 &&
    box.y + y < viewport.height &&
    box.y + box.height + y > 0
  );
}

/**
 * Moves the map just far enough that the box `key` can be seen, without zooming. Used when the
 * window gets smaller, for example because the file of a clicked box opens beside the map.
 */
export function revealBox(camera: Camera, key: string, viewport: Size, layout: LayoutAt): Camera {
  const from = clampCamera(camera, viewport);
  const box = layout(from.scale).find((c) => c.node.key === key);
  if (!box) {
    return camera;
  }
  /** Along one axis: a box that fits is shown whole; a larger one only has to be on screen. */
  const shift = (offset: number, start: number, length: number, space: number) => {
    if (length <= space) {
      return Math.max(Math.min(offset, space - start - length), -start);
    }
    return start + offset < space && start + length + offset > 0 ? offset : -start;
  };
  const x = shift(from.x, box.x, box.width, viewport.width);
  const y = shift(from.y, box.y, box.height, viewport.height);
  return clampCamera({ ...from, x, y }, viewport);
}

/** A label needs this much room to be worth showing. */
export const LABEL_SIZE = { width: 48, height: 16 };

/**
 * How far to move a box's label so that it stays in the window when the box's corner is outside it.
 * A parent's label only moves sideways: further down stand its children.
 */
export function labelShift(cell: Cell, offset: Point): Point {
  const shift = (start: number, length: number, needed: number) =>
    Math.min(Math.max(-start, 0), Math.max(length - needed, 0));
  return {
    x: shift(cell.x + offset.x, cell.width, LABEL_SIZE.width),
    y: cell.isLeaf ? shift(cell.y + offset.y, cell.height, LABEL_SIZE.height) : 0,
  };
}

/**
 * Hovering `key` outlines every instance of the same component. Only if there are several is the
 * rest dimmed, apart from what stands inside one of them.
 */
export function highlight(index: TreeIndex, key: string | undefined) {
  const hits = new Set<string>();
  const dimmed = new Set<string>();
  const hovered = index.nodes.get(key ?? '')?.node;
  if (!hovered) {
    return { hits, dimmed };
  }
  const { defId } = hovered;
  if (!defId || (index.uses.get(defId) ?? 0) < 2) {
    hits.add(hovered.key);
    return { hits, dimmed };
  }
  const visit = (node: InstanceNode, insideHit: boolean) => {
    const isHit = node.defId === defId;
    if (isHit) {
      hits.add(node.key);
    } else if (!insideHit) {
      dimmed.add(node.key);
    }
    node.children.forEach((child) => visit(child, insideHit || isHit));
  };
  visit(index.root, false);
  return { hits, dimmed };
}

/** A mark sticks to the component (all its instances), else to the file or folder. */
export function markId(node: InstanceNode): string {
  return node.defId ?? node.file ?? node.key;
}

export function toggleMark(view: ViewState, id: string): ViewState {
  const marked = view.marked.includes(id) ? view.marked.filter((m) => m !== id) : [...view.marked, id];
  return { ...view, marked };
}

/** The saved state, as far as it can be trusted: it may come from an older version. */
export function readState(saved: unknown): ViewState {
  const { camera, selected, marked, libraries, detailsHidden } = (typeof saved === 'object' && saved !== null ? saved : {}) as Partial<ViewState>;
  const usable =
    camera &&
    [camera.x, camera.y, camera.width, camera.height, camera.scale].every(Number.isFinite) &&
    camera.width > 0 &&
    camera.height > 0 &&
    camera.scale > 1;
  return {
    marked: Array.isArray(marked) ? marked.filter((id) => typeof id === 'string') : [],
    ...(typeof selected === 'string' && { selected }),
    ...(usable && { camera }),
    ...((libraries === 'flat' || libraries === 'hidden') && { libraries }),
    ...(detailsHidden === true && { detailsHidden }),
  };
}
