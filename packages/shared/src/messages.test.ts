import { describe, expect, it } from 'vitest';
import { isSafeRelativePath, isWebviewMessage } from './messages.js';

describe('isWebviewMessage', () => {
  it.each([
    [{ type: 'ready' }],
    [{ type: 'refresh' }],
    [{ type: 'openFile', file: 'app/page.tsx', line: 3 }],
  ])('accepts %j', (message) => {
    expect(isWebviewMessage(message)).toBe(true);
  });

  it.each([
    [null],
    ['ready'],
    [{ type: 'other' }],
    [{ type: 'openFile', file: 'app/page.tsx' }],
    [{ type: 'openFile', file: 'app/page.tsx', line: 0 }],
    [{ type: 'openFile', file: 7, line: 1 }],
  ])('rejects %j', (message) => {
    expect(isWebviewMessage(message)).toBe(false);
  });
});

describe('isSafeRelativePath', () => {
  it.each(['app/page.tsx', 'src/app/(site)/[slug]/page.tsx', 'app/..hidden/x.ts'])('accepts %s', (path) => {
    expect(isSafeRelativePath(path)).toBe(true);
  });

  it.each(['', '../secret', 'app/../../secret', 'app\\..\\..\\secret', '/etc/passwd', 'C:/Windows/x', '\\\\host\\x'])(
    'rejects %j',
    (path) => {
      expect(isSafeRelativePath(path)).toBe(false);
    },
  );
});
