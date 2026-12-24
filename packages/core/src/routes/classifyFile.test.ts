import { describe, expect, it } from 'vitest';
import { classifyFile, DEFAULT_PAGE_EXTENSIONS, type FileClass } from './classifyFile.js';

const special = (s: Extract<FileClass, { kind: 'special' }>['special']): FileClass => ({ kind: 'special', special: s });
const metadata = (m: Extract<FileClass, { kind: 'metadata' }>['metadata']): FileClass => ({ kind: 'metadata', metadata: m });
const other: FileClass = { kind: 'other' };

describe('classifyFile with default pageExtensions', () => {
  const cases: Array<[fileName: string, expected: FileClass]> = [
    ['page.tsx', special('page')],
    ['page.ts', special('page')],
    ['page.jsx', special('page')],
    ['page.js', special('page')],
    ['layout.tsx', special('layout')],
    ['template.tsx', special('template')],
    ['loading.tsx', special('loading')],
    ['error.tsx', special('error')],
    ['global-error.tsx', special('global-error')],
    ['not-found.tsx', special('not-found')],
    ['forbidden.tsx', special('forbidden')],
    ['unauthorized.tsx', special('unauthorized')],
    ['default.tsx', special('default')],
    ['route.ts', special('route')],

    // look-alikes
    ['page.mdx', other], // mdx not in defaults
    ['Page.tsx', other], // case-sensitive
    ['page.test.tsx', other], // "test.tsx" is not a page extension
    ['page.d.ts', other],
    ['page.module.css', other],
    ['page', other],
    ['my-page.tsx', other],
    ['button.tsx', other],
    ['utils.ts', other],
    ['globals.css', other],

    // metadata
    ['favicon.ico', metadata('favicon')],
    ['icon.png', metadata('icon')],
    ['icon.svg', metadata('icon')],
    ['icon.tsx', metadata('icon')],
    ['icon1.png', metadata('icon')],
    ['apple-icon.jpg', metadata('apple-icon')],
    ['opengraph-image.tsx', metadata('opengraph-image')],
    ['opengraph-image.png', metadata('opengraph-image')],
    ['twitter-image.png', metadata('twitter-image')],
    ['sitemap.ts', metadata('sitemap')],
    ['sitemap.xml', metadata('sitemap')],
    ['robots.txt', metadata('robots')],
    ['robots.ts', metadata('robots')],
    ['manifest.json', metadata('manifest')],
    ['manifest.webmanifest', metadata('manifest')],

    // metadata look-alikes
    ['favicon.png', other], // favicon must be .ico
    ['sitemap.txt', other],
    ['icon.css', other],
  ];

  it.each(cases)('%s', (fileName, expected) => {
    expect(classifyFile(fileName, DEFAULT_PAGE_EXTENSIONS)).toEqual(expected);
  });
});

describe('classifyFile with custom pageExtensions', () => {
  it('page.mdx counts when mdx is configured', () => {
    expect(classifyFile('page.mdx', ['tsx', 'mdx'])).toEqual(special('page'));
  });

  it('page.tsx does not count when only mdx is configured', () => {
    expect(classifyFile('page.tsx', ['mdx'])).toEqual(other);
  });

  it('metadata extensions do not depend on pageExtensions', () => {
    expect(classifyFile('icon.tsx', ['mdx'])).toEqual(metadata('icon'));
  });
});
