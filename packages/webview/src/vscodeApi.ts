// Thin wrapper around the VS Code webview API.
// Inside VS Code, `acquireVsCodeApi` is injected as a global and may be called only once.
// In a plain browser tab (npm run dev) it does not exist, so we fall back to a shim that logs.

export interface VsCodeApi {
  postMessage(message: unknown): void;
  getState<T>(): T | undefined;
  setState<T>(state: T): void;
}

declare global {
  function acquireVsCodeApi(): VsCodeApi;
}

function createBrowserShim(): VsCodeApi {
  let state: unknown;
  return {
    postMessage: (message) => console.log('[vscode shim] postMessage', message),
    getState: <T,>() => state as T | undefined,
    setState: (next) => { state = next; },
  };
}

export const vscode: VsCodeApi =
  typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : createBrowserShim();
