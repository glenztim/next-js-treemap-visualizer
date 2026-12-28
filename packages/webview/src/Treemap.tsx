import { memo, type CSSProperties } from 'react';
import type { Cell } from './layout';
import { vscode } from './vscodeApi';

const MIN_LABEL_WIDTH = 48;
const MIN_LABEL_HEIGHT = 16;

/** memo: a cell is only re-rendered when its own `cell` object changes. */
const CellBox = memo(function CellBox({ cell }: { cell: Cell }) {
  const { node, x, y, width, height, depth, isLeaf } = cell;
  const { file, line = 1 } = node;

  const className = [
    'cell',
    `cell-${node.kind}`,
    isLeaf ? 'cell-leaf' : 'cell-parent',
    node.conditional ? 'cell-conditional' : '',
    node.passedIn ? 'cell-passed' : '',
    node.runsOn ? `cell-${node.runsOn}` : '',
    node.clientBoundary ? 'cell-client-start' : '',
    file ? 'cell-clickable' : '',
  ].join(' ');
  // --depth is a CSS variable that the stylesheet turns into a background tint.
  const style = { left: x, top: y, width, height, '--depth': Math.min(depth, 6) } as CSSProperties;
  // The own-code block of a parent has no name of its own.
  const label = node.kind === 'self' ? 'own code' : node.name;
  const details = [
    node.name,
    file,
    `${node.value} lines`,
    node.runsOn === 'server' ? 'runs on the server' : '',
    node.runsOn === 'client' ? 'client code: sent to the browser' : '',
    node.clientBoundary ? '"use client" starts here' : '',
    node.conditional ? 'only in some builds' : '',
    node.passedIn ? 'passed in: the component around it only places it, it does not render it' : '',
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <div
      className={className}
      style={style}
      title={details}
      onClick={file ? () => vscode.postMessage({ type: 'openFile', file, line }) : undefined}
    >
      {width >= MIN_LABEL_WIDTH && height >= MIN_LABEL_HEIGHT && <span className="cell-label">{label}</span>}
    </div>
  );
});

/** A flat list of absolutely positioned boxes. The nesting is only visual. */
export function Treemap({ cells }: { cells: Cell[] }) {
  return cells.map((cell) => <CellBox key={cell.node.key} cell={cell} />);
}
