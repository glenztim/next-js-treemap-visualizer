import type { SegmentInfo } from '@nextmap/shared';
import { describe, expect, it } from 'vitest';
import { classifySegment } from './classifySegment.js';

describe('classifySegment', () => {
  const valid: Array<[folder: string, expected: SegmentInfo]> = [
    ['blog', { kind: 'static', urlPart: 'blog' }],
    ['about-us', { kind: 'static', urlPart: 'about-us' }],
    ['(marketing)', { kind: 'group', urlPart: null }],
    ['[slug]', { kind: 'dynamic', param: 'slug', urlPart: '[slug]' }],
    ['[...slug]', { kind: 'catchAll', param: 'slug', urlPart: '[...slug]' }],
    ['[[...slug]]', { kind: 'optionalCatchAll', param: 'slug', urlPart: '[[...slug]]' }],
    ['@modal', { kind: 'parallel', urlPart: null }],
    ['_components', { kind: 'private', urlPart: null }],
    ['%5Fescaped', { kind: 'static', urlPart: '_escaped' }],
    ['(.)photo', { kind: 'static', intercept: '(.)', urlPart: 'photo' }],
    ['(..)photo', { kind: 'static', intercept: '(..)', urlPart: 'photo' }],
    ['(..)(..)photo', { kind: 'static', intercept: '(..)(..)', urlPart: 'photo' }],
    ['(...)photo', { kind: 'static', intercept: '(...)', urlPart: 'photo' }],
    ['(.)[id]', { kind: 'dynamic', intercept: '(.)', param: 'id', urlPart: '[id]' }],
  ];

  it.each(valid)('%s', (folder, expected) => {
    expect(classifySegment(folder)).toEqual(expected);
  });

  const invalid = [
    '[[slug]]', // optional segments must be catch-all
    '[]',
    '[...]',
    '[[...]]',
    '[slug',
    'slug]',
    '()',
  ];

  it.each(invalid)('%s is invalid', (folder) => {
    expect(classifySegment(folder)).toMatchObject({ kind: 'invalid', urlPart: null });
  });
});
