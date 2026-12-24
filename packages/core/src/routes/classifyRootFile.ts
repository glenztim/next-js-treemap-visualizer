import type { RootFileKind } from '@nextmap/shared';

/** Every file name that counts. There are few enough to list them all. */
const ROOT_FILES: ReadonlyMap<string, RootFileKind> = new Map<string, RootFileKind>([
  ['proxy.ts', 'proxy'],
  ['proxy.js', 'proxy'],
  ['middleware.ts', 'proxy'],
  ['middleware.js', 'proxy'],
  ['instrumentation.ts', 'instrumentation'],
  ['instrumentation.js', 'instrumentation'],
  ['instrumentation-client.ts', 'instrumentation-client'],
  ['instrumentation-client.js', 'instrumentation-client'],
]);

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
  return ROOT_FILES.get(fileName) ?? null;
}
