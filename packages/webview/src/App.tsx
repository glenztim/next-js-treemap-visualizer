import { buildInstanceTree, type ProjectModel } from '@nextmap/shared';
import { useMemo } from 'react';
import { Legend } from './Legend';
import { MapView } from './MapView';
import { useHost } from './useHost';
import { useViewState } from './useViewState';
import { indexTree, markId, toggleMark, withoutLibraries } from './view';
import { vscode } from './vscodeApi';

/** A failure here should show up as a message, not as a blank panel. */
function buildTree(model: ProjectModel, hideLibraries: boolean) {
  try {
    const tree = buildInstanceTree(model);
    return { index: indexTree(hideLibraries ? withoutLibraries(tree) : tree) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

function App() {
  const { model, analyzing, error } = useHost();
  const [view, setView] = useViewState();

  // useMemo: recompute only when the inputs change, not on every render.
  const hideLibraries = view.hideLibraries ?? false;
  const built = useMemo(() => (model ? buildTree(model, hideLibraries) : undefined), [model, hideLibraries]);
  const index = built?.index;

  const problem = error ?? built?.error;
  const selected = index?.nodes.get(view.selected ?? '')?.node;
  const selectedMark = selected && markId(selected);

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
        <div className="actions">
          <button
            title="Boxes for components from packages (next/*, npm)"
            onClick={() => setView((v) => ({ ...v, hideLibraries: !v.hideLibraries }))}
          >
            {hideLibraries ? 'Show libraries' : 'Hide libraries'}
          </button>
          <button
            disabled={!selectedMark}
            title="Mark or unmark the outlined box"
            onClick={() => selectedMark && setView((v) => toggleMark(v, selectedMark))}
          >
            {selectedMark && view.marked.includes(selectedMark) ? 'Unmark' : 'Mark'}
          </button>
          <button disabled={view.marked.length === 0} onClick={() => setView((v) => ({ ...v, marked: [] }))}>
            Clear marks
          </button>
          <button onClick={() => vscode.postMessage({ type: 'refresh' })}>Refresh</button>
        </div>
      </header>
      {problem && <p className="problem">{problem}</p>}
      {index ? <MapView index={index} view={view} setView={setView} /> : <main className="map" />}
    </>
  );
}

export default App;
