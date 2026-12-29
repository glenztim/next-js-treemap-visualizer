import { useEffect, useState } from 'react';
import { readState, type ViewState } from './view';
import { vscode } from './vscodeApi';

/** The view state, saved with VS Code so that it survives the panel being hidden. */
export function useViewState() {
  const [view, setView] = useState<ViewState>(() => readState(vscode.getState()));
  // The braces matter: setState returns the state, and an effect must not return that.
  useEffect(() => {
    vscode.setState(view);
  }, [view]);
  return [view, setView] as const;
}
