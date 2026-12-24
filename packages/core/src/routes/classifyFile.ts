import type { MetadataFileKind, SpecialFileKind } from '@nextmap/shared';

export type FileClass =
  | { kind: 'special'; special: SpecialFileKind }
  | { kind: 'metadata'; metadata: MetadataFileKind }
  | { kind: 'other' };

/** Next.js default for `pageExtensions` in next.config. */
export const DEFAULT_PAGE_EXTENSIONS: readonly string[] = ['tsx', 'ts', 'jsx', 'js'];

/**
 * Classifies ONE file name (not a path) inside the app directory. Pure; no filesystem.
 *
 * Special files: `<name>.<ext>` where <name> is one of SpecialFileKind and <ext> is one of
 * `pageExtensions` (so `page.mdx` only counts when the project added 'mdx').
 * - page:          makes the folder's URL reachable; the UI for that route.
 * - layout:        wraps page and nested layouts; keeps state across navigation.
 * - template:      like layout but re-mounts on every navigation.
 * - loading:       Suspense fallback around the segment.
 * - error:         error boundary around the segment (must be a client component).
 * - global-error:  error boundary for the root layout itself.
 * - not-found / forbidden / unauthorized: UI for notFound() / forbidden() / unauthorized().
 * - default:       fallback for a parallel-route slot when the URL doesn't match it.
 * - route:         HTTP handler (GET/POST...), no UI. A folder can't have both page and route.
 * Matching is case-sensitive: `Page.tsx` is just a component file.
 *
 * Metadata files use their own fixed extensions (not pageExtensions):
 * - favicon:          favicon.ico
 * - icon:             icon.(ico|jpg|jpeg|png|svg) or generated icon.(js|ts|tsx); numbered variants icon1.png …
 * - apple-icon:       apple-icon.(jpg|jpeg|png) or .(js|ts|tsx); numbered variants allowed
 * - opengraph-image / twitter-image: .(jpg|jpeg|png|gif) or .(js|ts|tsx); numbered variants allowed
 * - sitemap:          sitemap.(xml|js|ts)
 * - robots:           robots.(txt|js|ts)
 * - manifest:         manifest.(json|webmanifest|js|ts)
 *
 * Everything else → { kind: 'other' } (components, utils, CSS, tests...).
 */
export function classifyFile(fileName: string, pageExtensions: readonly string[]): FileClass {
  throw new Error(`TODO(M1): classifyFile(${JSON.stringify(fileName)}, [${pageExtensions.join(', ')}])`);
}
