import { buildInstanceTree, type ProjectModel } from '@nextmap/shared';
import { useMemo } from 'react';
import { layoutCells } from './layout';
import { Legend } from './Legend';
import { Treemap } from './Treemap';
import { useElementSize } from './useElementSize';
import { useHost } from './useHost';
import { vscode } from './vscodeApi';

/** A failure here should show up as a message, not as a blank panel. */
function buildTree(model: ProjectModel) {
  try {
    return { tree: buildInstanceTree(model) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

function App() {
  const { model, analyzing, error } = useHost();
  const [mapRef, width, height] = useElementSize();

  // useMemo: recompute only when the inputs change, not on every render.
  const built = useMemo(() => (model ? buildTree(model) : undefined), [model]);
  const tree = built?.tree;
  const cells = useMemo(() => (tree ? layoutCells(tree, width, height) : []), [tree, width, height]);

  const problem = error ?? built?.error;

  return (
    <>
      <header className="toolbar">
        <strong>{model?.name ?? 'Next.js map'}</strong>
        {analyzing && <span>Analysing…</span>}
        <Legend />
        {model && model.diagnostics.length > 0 && (
          <span title={model.diagnostics.map((d) => `${d.severity}: ${d.message} ${d.file ?? ''}`).join('\n')}>
            {model.diagnostics.length} warning(s)
          </span>
        )}
        <button onClick={() => vscode.postMessage({ type: 'refresh' })}>Refresh</button>
      </header>
      {problem && <p className="problem">{problem}</p>}
      <main className="map" ref={mapRef}>
        <Treemap cells={cells} />
      </main>
    </>
  );
}

export default App;
