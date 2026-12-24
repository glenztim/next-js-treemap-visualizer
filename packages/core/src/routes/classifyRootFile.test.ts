import type { RootFileKind } from '@nextmap/shared';
import { describe, expect, it } from 'vitest';
import { classifyRootFile } from './classifyRootFile.js';

describe('classifyRootFile', () => {
  const cases: Array<[fileName: string, expected: RootFileKind | null]> = [
    ['proxy.ts', 'proxy'],
    ['proxy.js', 'proxy'],
    ['middleware.ts', 'proxy'],
    ['middleware.js', 'proxy'],
    ['instrumentation.ts', 'instrumentation'],
    ['instrumentation.js', 'instrumentation'],
    ['instrumentation-client.ts', 'instrumentation-client'],
    ['next.config.ts', null],
    ['proxy.css', null],
    ['Proxy.ts', null],
    ['package.json', null],
  ];

  it.each(cases)('%s → %s', (fileName, expected) => {
    expect(classifyRootFile(fileName)).toBe(expected);
  });
});
