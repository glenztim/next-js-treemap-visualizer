import { memo, type CSSProperties } from 'react';
import type { Cell } from './layout';
import { LABEL_SIZE, labelShift, markId, type Point, type TreeIndex } from './view';

interface CellProps {
  cell: Cell;
  /** How many instances this component has on the whole map. */
  uses: number;
  hit: boolean;
  dimmed: boolean;
  marked: boolean;
  /** See labelShift(). Zero for nearly all boxes. */
  labelX: number;
  labelY: number;
}

/** memo: a cell is only re-rendered when one of its props changes, so hovering stays quick. */
const CellBox = memo(function CellBox({ cell, uses, hit, dimmed, marked, labelX, labelY }: CellProps) {
  const { node, x, y, width, height, depth, isLeaf } = cell;

  const className = [
    'cell',
    `cell-${node.kind}`,
    isLeaf ? 'cell-leaf' : 'cell-parent',
    node.conditional ? 'cell-conditional' : '',
    node.passedIn ? 'cell-passed' : '',
    node.runsOn ? `cell-${node.runsOn}` : '',
    node.clientBoundary ? 'cell-client-start' : '',
    node.file ? 'cell-clickable' : '',
    marked ? 'cell-marked' : '',
    hit ? 'cell-hit' : '',
    dimmed ? 'cell-dim' : '',
  ].join(' ');
  // --depth is a CSS variable that the stylesheet turns into a background tint.
  const style = { left: x, top: y, width, height, '--depth': Math.min(depth, 6) } as CSSProperties;
  // The own-code block of a parent has no name of its own. Once its label has moved, the parent's
  // name is probably out of sight, so then it says whose code this is.
  const ownCode = labelX || labelY ? `own code of ${node.name}` : 'own code';
  const label = node.kind === 'self' ? ownCode : node.name;
  const details = [
    node.name,
    // A package leaf has no file or lines of its own; its file is where the tag is written.
    node.from ? `from ${node.from}` : node.file,
    node.from ? `used in ${node.file}, line ${node.line}` : `${node.value} lines`,
    uses > 1 ? `used in ${uses} places in the project` : '',
    node.runsOn === 'server' ? 'runs on the server' : '',
    node.runsOn === 'client' ? 'client code: sent to the browser' : '',
    node.clientBoundary ? '"use client" starts here' : '',
    node.conditional ? 'only in some builds' : '',
    node.passedIn ? 'passed in: the component around it only places it, it does not render it' : '',
  ]
    .filter(Boolean)
    .join('\n');

  return (
    // The own-code block has no key: the mouse goes through it to its parent.
    <div className={className} style={style} title={details} data-key={node.kind === 'self' ? undefined : node.key}>
      {width >= LABEL_SIZE.width && height >= LABEL_SIZE.height && (
        <span className="cell-label" style={{ marginLeft: labelX, marginTop: labelY }}>
          {label}
        </span>
      )}
    </div>
  );
});

interface TreemapProps {
  cells: Cell[];
  index: TreeIndex;
  hits: ReadonlySet<string>;
  dimmed: ReadonlySet<string>;
  marked: ReadonlySet<string>;
  selected?: string;
  /** Where the canvas stands in the window. */
  offset: Point;
}

/** A flat list of absolutely positioned boxes. The nesting is only visual. */
export function Treemap({ cells, index, hits, dimmed, marked, selected, offset }: TreemapProps) {
  const outlined = cells.find((cell) => cell.node.key === selected);
  return (
    <>
      {cells.map((cell) => {
        const { key, defId } = cell.node;
        const isSelf = cell.node.kind === 'self';
        const isMarked = !isSelf && marked.has(markId(cell.node));
        const shift = labelShift(cell, offset);
        return (
          <CellBox
            key={key}
            cell={cell}
            uses={index.uses.get(defId ?? '') ?? 0}
            hit={hits.has(key)}
            dimmed={dimmed.has(key) && !isMarked}
            marked={isMarked}
            labelX={shift.x}
            labelY={shift.y}
          />
        );
      })}
      {/* Drawn after all cells, so that nothing inside the clicked box covers its frame. */}
      {outlined && (
        <div
          className="selection"
          style={{ left: outlined.x, top: outlined.y, width: outlined.width, height: outlined.height }}
        />
      )}
    </>
  );
}
