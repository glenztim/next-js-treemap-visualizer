import { buildInstanceTree, type ProjectModel } from '@nextmap/shared';
import { useMemo } from 'react';
import { describeBox } from './details';
import { DetailsPanel } from './DetailsPanel';
import { Legend } from './Legend';
import { MapView } from './MapView';
import { useHost } from './useHost';
import { useViewState } from './useViewState';
import { arrangeLibraries, indexTree, markId, toggleMark, type LibraryMode } from './view';
import { vscode } from './vscodeApi';

/** A failure here should show up as a message, not as a blank panel. */
function buildTree(model: ProjectModel, libraries: LibraryMode) {
  try {
    return { index: indexTree(arrangeLibraries(buildInstanceTree(model), libraries)) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

function App() {
  const { model, analyzing, error } = useHost();
  const [view, setView] = useViewState();

  // useMemo: recompute only when the inputs change, not on every render.
  const libraries = view.libraries ?? 'nested';
  const built = useMemo(() => (model ? buildTree(model, libraries) : undefined), [model, libraries]);
  const index = built?.index;

  const problem = error ?? built?.error;
  const selected = index?.nodes.get(view.selected ?? '')?.node;
  const selectedMark = selected && markId(selected);
  const showDetails = !view.detailsHidden;
  const toggleDetails = () => setView((v) => ({ ...v, detailsHidden: v.detailsHidden ? undefined : true }));
  const details = useMemo(
    () => (model && index ? describeBox(model, index, view.selected) : undefined),
    [model, index, view.selected],
  );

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
          <label title="Boxes for components from packages (next/*, npm)">
            Libraries{' '}
            <select
              value={libraries}
              onChange={(event) => {
                const mode = event.target.value as LibraryMode;
                setView((v) => ({ ...v, libraries: mode === 'nested' ? undefined : mode }));
              }}
            >
              <option value="nested">Nested</option>
              <option value="flat">Side by side</option>
              <option value="hidden">Hidden</option>
            </select>
          </label>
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
      <div className="body">
        <div className="map-column">
          {index ? <MapView index={index} view={view} setView={setView} /> : <main className="map" />}
        </div>
        <DetailsPanel details={details} open={showDetails} onToggle={toggleDetails} />
      </div>
    </>
  );
}

export default App;
