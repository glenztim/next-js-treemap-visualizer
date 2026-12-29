// Thin wrapper around the VS Code webview API.
// Inside VS Code, `acquireVsCodeApi` is injected as a global and may be called only once.
// In a plain browser tab (npm run dev) it does not exist, so we fall back to a stand-in host.
import type { WebviewMessage } from '@nextmap/shared';
import { answerAsHost } from './devHost';

export interface VsCodeApi {
  postMessage(message: WebviewMessage): void;
  getState<T>(): T | undefined;
  /** Returns what it was given, as VS Code does. Mind that in an effect: React takes a returned value for a cleanup. */
  setState<T>(state: T): T;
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
    setState: (next) => {
      state = next;
      return next;
    },
  };
}

export const vscode: VsCodeApi =
  typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : createBrowserShim();
