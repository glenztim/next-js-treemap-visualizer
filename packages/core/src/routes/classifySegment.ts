import type { SegmentInfo } from '@nextmap/shared';

/**
 * Classifies ONE folder name inside the app directory. Pure; no filesystem.
 *
 * Next.js conventions (App Router):
 * - `blog`          static segment, adds "blog" to the URL.
 * - `(marketing)`   route group: organises files (and can give a subtree its own layout)
 *                   but adds nothing to the URL.
 * - `[slug]`        dynamic segment: matches one URL segment, available as `params.slug`.
 * - `[...slug]`     catch-all: one or more segments (`/docs/a/b` → slug = ['a', 'b']).
 * - `[[...slug]]`   optional catch-all: also matches zero segments (`/docs`).
 *                   `[[slug]]` (optional but not catch-all) does not exist → invalid.
 * - `@modal`        parallel route ("slot"): the parent layout receives it as a prop named
 *                   `modal`, next to `children`. Adds nothing to the URL.
 * - `_components`   private folder: it and everything below are excluded from routing.
 * - `%5Fescaped`    URL-encoded underscore: a normal static segment whose URL part is "_escaped".
 * - `(.)photo`      intercepting route: shows `photo` "in place" (e.g. as a modal) when navigated
 *                   to from within the app. Markers: `(.)` same level, `(..)` one level up,
 *                   `(..)(..)` two levels up, `(...)` from the app root. Strip the marker, put it
 *                   in `intercept`, and classify the rest (`(.)[id]` is dynamic with intercept `(.)`).
 *                   Careful: `(.)` also looks like a group; check for intercept markers first.
 *
 * Anything Next.js would reject (`[]`, `[...]`, `[slug`, `()`, `[[slug]]`) → kind 'invalid'.
 * `urlPart` is null for group, parallel, private and invalidQ.
 */
export function classifySegment(folderName: string): SegmentInfo {
  // Intercept markers come first, because `(.)` would otherwise look like a group.
  // Longest first, so `(..)(..)` is not mistaken for `(..)`.
  for (const marker of ['(..)(..)', '(...)', '(..)', '(.)'] as const) {
    if (folderName.startsWith(marker)) {
      const rest = folderName.slice(marker.length);
      if (rest === '') {
        return { kind: 'invalid', urlPart: null };
      }
      // Classify what follows the marker, then add the marker to the result.
      return { ...classifySegment(rest), intercept: marker };
    }
  }

  if (folderName.startsWith('%5F')) {
    return { kind: 'static', urlPart: '_' + folderName.slice(3) };
  }
  if (folderName.startsWith('_')) {
    return { kind: 'private', urlPart: null };
  }

  if (folderName.startsWith('@')) {
    return { kind: 'parallel', urlPart: null };
  }

  if (folderName.startsWith('(') && folderName.endsWith(')')) {
    if(folderName === '()') {
      return { kind: 'invalid', urlPart: null };
    } else {
      return { kind: 'group', urlPart: null };
    }
  }

  if (folderName.startsWith('[')) {
    if(folderName.length < 3 || !folderName.endsWith(']')) {
      return { kind: 'invalid', urlPart: null };
    } else if (folderName.startsWith('[[') && folderName.endsWith(']]')) {
      if (folderName.startsWith('[[...') && folderName.length > 7) {
        return { kind: 'optionalCatchAll', param: folderName.slice(5, -2), urlPart: folderName };
      } else {
        return { kind: 'invalid', urlPart: null };
      }
    } else if (folderName.startsWith('[...')) {
      if (folderName.length > 5) {
        return { kind: 'catchAll', param: folderName.slice(4, -1), urlPart: folderName };
      } else {
        return { kind: 'invalid', urlPart: null };
      }
    } else  {
      return { kind: 'dynamic', param: folderName.slice(1, -1), urlPart: folderName };
    }
  }

  // A bracket left over here is unbalanced, e.g. `slug]`.
  if (folderName.includes('[') || folderName.includes(']')) {
    return { kind: 'invalid', urlPart: null };
  }

  return { kind: 'static', urlPart: folderName };
}