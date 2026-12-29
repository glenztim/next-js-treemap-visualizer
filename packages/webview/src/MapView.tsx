// The map, its zoom controls and everything that reacts to the mouse and keyboard. The rules live
// in view.ts; this component connects them to events.
import type { InstanceNode } from '@nextmap/shared';
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { createLayout } from './layout';
import { Treemap } from './Treemap';
import { useElementSize } from './useElementSize';
import {
  clampCamera,
  frameBox,
  highlight,
  isInView,
  markId,
  panCamera,
  revealBox,
  toggleMark,
  zoomCamera,
  type Point,
  type TreeIndex,
  type ViewState,
} from './view';
import { vscode } from './vscodeApi';

/** Zoom factor per pixel of wheel movement; one notch of a mouse wheel (100) is about 1.2. */
const WHEEL_SPEED = 0.002;
/** Zoom factor of the + and - buttons. */
const BUTTON_STEP = 1.5;
/** How far the mouse has to move with the button down to count as dragging, not clicking. */
const DRAG_START = 4;

interface Props {
  index: TreeIndex;
  view: ViewState;
  setView: (change: (view: ViewState) => ViewState) => void;
}

function openFile(node: InstanceNode): void {
  if (node.file) {
    vscode.postMessage({ type: 'openFile', file: node.file, line: node.line ?? 1 });
  }
}

/** The key of the box an event happened on. */
const keyAt = (event: MouseEvent) => (event.target as Element).closest<HTMLElement>('[data-key]')?.dataset.key;

export function MapView({ index, view, setView }: Props) {
  const [sizeRef, width, height] = useElementSize();
  const map = useRef<HTMLElement | null>(null);
  const mapRef = useCallback(
    (element: HTMLElement | null) => {
      map.current = element;
      return sizeRef(element);
    },
    [sizeRef],
  );
  const [hovered, setHovered] = useState<string>();
  const [menu, setMenu] = useState<{ x: number; y: number; key: string }>();
  const [dragging, setDragging] = useState(false);
  /** Where the mouse was last, while the button is down on a zoomed map. */
  const drag = useRef<Point & { moved: boolean }>(undefined);

  const { camera } = view;
  const viewport = useMemo(() => ({ width, height }), [width, height]);
  // While zoomed the layout keeps the size it was made for.
  const layoutWidth = camera?.width ?? width;
  const layoutHeight = camera?.height ?? height;
  const layout = useMemo(() => createLayout(index.root, layoutWidth, layoutHeight), [index, layoutWidth, layoutHeight]);

  const scale = camera?.scale ?? 1;
  const cells = useMemo(() => layout(scale), [layout, scale]);
  const shown = camera && width > 0 && height > 0 ? clampCamera(camera, viewport) : camera;
  const offsetX = shown?.x ?? 0;
  const offsetY = shown?.y ?? 0;
  // Zoomed in, most boxes are outside the window and need not be drawn.
  const visible = camera
    ? cells.filter(
        (c) => c.x + offsetX < width && c.x + c.width + offsetX > 0 && c.y + offsetY < height && c.y + c.height + offsetY > 0,
      )
    : cells;

  const { hits, dimmed } = useMemo(() => highlight(index, dragging ? undefined : hovered), [index, hovered, dragging]);
  const marked = useMemo(() => new Set(view.marked), [view.marked]);

  /** Zooms by `factor` around a point of the map. */
  const zoomBy = useCallback(
    (factor: number, point: Point) => {
      if (viewport.width > 0 && viewport.height > 0) {
        setView((v) => ({ ...v, camera: zoomCamera(v.camera, factor, point, viewport, layout) }));
      }
    },
    [viewport, layout, setView],
  );
  const zoomAtCentre = (factor: number) => zoomBy(factor, { x: width / 2, y: height / 2 });
  const showAll = useCallback(() => setView((v) => ({ ...v, camera: undefined })), [setView]);

  // Added by hand: React's onWheel cannot call preventDefault, which keeps the page from scrolling.
  useEffect(() => {
    const element = map.current;
    if (!element) {
      return undefined;
    }
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setMenu(undefined);
      // deltaMode 1 counts lines, not pixels. With ctrlKey it is a pinch, which sends small numbers.
      const delta = event.deltaY * (event.deltaMode === 1 ? 33 : 1) * (event.ctrlKey ? 5 : 1);
      const { left, top } = element.getBoundingClientRect();
      zoomBy(Math.exp(-delta * WHEEL_SPEED), { x: event.clientX - left, y: event.clientY - top });
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [zoomBy]);

  // A narrower window (say, a file opening beside the map) must not hide the outlined box.
  const previousViewport = useRef(viewport);
  useEffect(() => {
    const before = previousViewport.current;
    previousViewport.current = viewport;
    const smaller = viewport.width < before.width || viewport.height < before.height;
    if (!smaller || viewport.width <= 0 || viewport.height <= 0) {
      return;
    }
    setView((v) =>
      v.camera && v.selected && isInView(v.camera, v.selected, before, layout)
        ? { ...v, camera: revealBox(v.camera, v.selected, viewport, layout) }
        : v,
    );
  }, [viewport, layout, setView]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return;
      }
      // Esc undoes one thing: the menu, then the zoom, then the outline.
      if (menu) {
        setMenu(undefined);
      } else if (camera) {
        showAll();
      } else {
        setView((v) => ({ ...v, selected: undefined }));
      }
    };
    const closeMenu = () => setMenu(undefined);
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', closeMenu);
    window.addEventListener('resize', closeMenu);
    window.addEventListener('blur', closeMenu);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('resize', closeMenu);
      window.removeEventListener('blur', closeMenu);
    };
  }, [menu, camera, showAll, setView]);

  const onPointerDown = (event: PointerEvent) => {
    drag.current = camera && event.button === 0 ? { x: event.clientX, y: event.clientY, moved: false } : undefined;
  };

  const onPointerMove = (event: PointerEvent) => {
    const from = drag.current;
    // Bit 1 of `buttons`: the left button is still down.
    if (!from || !(event.buttons & 1)) {
      return;
    }
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    if (!from.moved) {
      if (Math.hypot(dx, dy) < DRAG_START) {
        return;
      }
      // Only now: capturing on button down would take the click away from the box.
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(true);
    }
    drag.current = { x: event.clientX, y: event.clientY, moved: true };
    setView((v) => (v.camera ? { ...v, camera: panCamera(v.camera, dx, dy, viewport) } : v));
  };

  const onClick = (event: MouseEvent) => {
    const node = index.nodes.get(keyAt(event) ?? '')?.node;
    // Letting go after dragging is not a click. detail > 1: the second click of a double-click.
    if (!node || drag.current?.moved || event.detail > 1) {
      return;
    }
    setView((v) => ({ ...v, selected: node.key }));
    openFile(node);
  };

  const onContextMenu = (event: MouseEvent) => {
    event.preventDefault();
    const key = keyAt(event);
    if (key !== undefined) {
      setView((v) => ({ ...v, selected: key }));
      setMenu({ x: event.clientX, y: event.clientY, key });
    }
  };

  const menuItems = (key: string): MenuItem[] => {
    const node = index.nodes.get(key)?.node;
    if (!node) {
      return [];
    }
    return [
      { label: marked.has(markId(node)) ? 'Unmark' : 'Mark', run: () => setView((v) => toggleMark(v, markId(node))) },
      ...(node.file ? [{ label: 'Open file', run: () => openFile(node) }] : []),
      { label: 'Zoom to this', run: () => setView((v) => ({ ...v, camera: frameBox(v.camera, key, viewport, layout) })) },
      ...(camera ? [{ label: 'Show all', run: showAll }] : []),
    ];
  };

  return (
    <>
      <nav className="zoombar">
        <button title="Zoom out" disabled={!camera} onClick={() => zoomAtCentre(1 / BUTTON_STEP)}>
          −
        </button>
        <span className="zoom-level">{Math.round(scale * 100)}%</span>
        <button title="Zoom in" onClick={() => zoomAtCentre(BUTTON_STEP)}>
          +
        </button>
        <button disabled={!camera} onClick={showAll}>
          Show all
        </button>
        <span className="hint">Scroll to zoom · drag to move · Esc shows all</span>
      </nav>
      <main
        className={['map', camera ? 'map-zoomed' : '', dragging ? 'map-dragging' : ''].join(' ')}
        ref={mapRef}
        onClick={onClick}
        onContextMenu={onContextMenu}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onMouseOver={(event) => setHovered(keyAt(event))}
        onMouseLeave={() => setHovered(undefined)}
      >
        {/* Dragging only moves this layer, so the boxes themselves are not drawn again. */}
        <div className="canvas" style={{ left: offsetX, top: offsetY }}>
          <Treemap
            cells={visible}
            index={index}
            hits={hits}
            dimmed={dimmed}
            marked={marked}
            selected={view.selected}
            offset={{ x: offsetX, y: offsetY }}
          />
        </div>
      </main>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.key)} />}
    </>
  );
}
