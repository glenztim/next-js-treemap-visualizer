// Thin wrapper around the VS Code webview API.
// Inside VS Code, `acquireVsCodeApi` is injected as a global and may be called only once.
// In a plain browser tab (npm run dev) it does not exist, so we fall back to a stand-in host.
import type { WebviewMessage } from '@nextmap/shared';
import { answerAsHost } from './devHost';

export interface VsCodeApi {
  postMessage(message: WebviewMessage): void;
  getState<T>(): T | undefined;
  setState<T>(state: T): void;
}

declare global {
  function acquireVsCodeApi(): VsCodeApi;
}

function createBrowserShim(): VsCodeApi {
  let state: unknown;
  return {
    postMessage: (message) => {
      console.log('[vscode shim] postMessage', message);
      answerAsHost(message);
    },
    getState: <T,>() => state as T | undefined,
    setState: (next) => { state = next; },
  };
}

export const vscode: VsCodeApi =
  typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : createBrowserShim();
