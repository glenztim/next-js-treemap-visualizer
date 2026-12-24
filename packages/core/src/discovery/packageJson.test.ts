import { describe, expect, it } from 'vitest';
import { readNextInfo } from './packageJson.js';

describe('readNextInfo', () => {
  it('finds next in dependencies', () => {
    const text = JSON.stringify({ name: 'shop', dependencies: { next: '16.3.0', react: '19.2.0' } });
    expect(readNextInfo(text)).toEqual({ name: 'shop', isNext: true, nextVersion: '16.3.0' });
  });

  it('finds next in devDependencies', () => {
    const text = JSON.stringify({ devDependencies: { next: '^15.1.0' } });
    expect(readNextInfo(text)).toEqual({ isNext: true, nextVersion: '^15.1.0' });
  });

  it('reports a non-Next package', () => {
    const text = JSON.stringify({ name: 'lib', dependencies: { react: '19.2.0' } });
    expect(readNextInfo(text)).toEqual({ name: 'lib', isNext: false });
  });

  it('handles a package.json without dependency fields', () => {
    expect(readNextInfo('{}')).toEqual({ isNext: false });
  });

  it('returns undefined for invalid JSON', () => {
    expect(readNextInfo('{ name: ')).toBeUndefined();
  });
});
