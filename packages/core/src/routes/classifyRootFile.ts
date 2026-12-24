import type { RootFileKind } from '@nextmap/shared';

/**
 * Classifies ONE file name that sits next to the app directory (project root, or `src/` when
 * the app directory is `src/app`). Pure; no filesystem.
 *
 * - `proxy.(ts|js)`:        runs before every request (rewrites, redirects, auth checks).
 *                           Called `middleware.(ts|js)` before Next.js 16; treat both as 'proxy'.
 * - `instrumentation.(ts|js)`:        server startup hook (tracing, logging).
 * - `instrumentation-client.(ts|js)`: runs in the browser before the app hydrates.
 *
 * Anything else → null.
 */
export function classifyRootFile(fileName: string): RootFileKind | null {
  throw new Error(`TODO(M1): classifyRootFile(${JSON.stringify(fileName)})`);
}
