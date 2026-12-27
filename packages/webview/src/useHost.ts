import type { HostMessage, ProjectModel } from '@nextmap/shared';
import { useEffect, useState } from 'react';
import { vscode } from './vscodeApi';

export interface HostState {
  model?: ProjectModel;
  analyzing: boolean;
  error?: string;
}

/** Listens to the extension host and tells it when the webview is able to receive. */
export function useHost(): HostState {
  const [state, setState] = useState<HostState>({ analyzing: true });

  useEffect(() => {
    const onMessage = ({ data }: MessageEvent<HostMessage>) => {
      if (data.type === 'model') {
        setState({ model: data.model, analyzing: false });
      } else if (data.type === 'status') {
        // Keep showing the old map while a new one is being computed.
        setState((previous) =>
          data.state === 'analyzing'
            ? { model: previous.model, analyzing: true }
            : { model: previous.model, analyzing: false, error: data.message },
        );
      }
    };
    window.addEventListener('message', onMessage);
    // Only after the listener exists: messages sent before that are lost.
    vscode.postMessage({ type: 'ready' });
    return () => window.removeEventListener('message', onMessage);
  }, []);

  return state;
}
