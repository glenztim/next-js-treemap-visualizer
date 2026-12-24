import { describe, expect, it } from 'vitest';
import { readNextConfigLiterals } from './nextConfig.js';

describe('readNextConfigLiterals', () => {
  it('reads a single-line pageExtensions literal', () => {
    const text = `const nextConfig = { pageExtensions: ['tsx', 'ts', 'mdx'] };\nexport default nextConfig;`;
    expect(readNextConfigLiterals(text)).toEqual({ pageExtensions: ['tsx', 'ts', 'mdx'] });
  });

  it('reads a multi-line literal with double quotes and a trailing comma', () => {
    const text = `module.exports = {\n  pageExtensions: [\n    "tsx",\n    "mdx",\n  ],\n};`;
    expect(readNextConfigLiterals(text)).toEqual({ pageExtensions: ['tsx', 'mdx'] });
  });

  it('reads basePath', () => {
    const text = `export default { basePath: '/docs', reactStrictMode: true };`;
    expect(readNextConfigLiterals(text)).toEqual({ basePath: '/docs' });
  });

  it('ignores non-literal values', () => {
    const text = `const exts = ['tsx'];\nexport default { pageExtensions: exts, basePath: process.env.BASE };`;
    expect(readNextConfigLiterals(text)).toEqual({});
  });

  const list = `const pageExtensions = ["tsx", "ts"];`;
  const usage = `export default { pageExtensions };`;

  it('follows a pageExtensions variable and marks what is pushed under an if', () => {
    const push = `if (process.env.VERCEL === undefined) pageExtensions.push("admin.tsx", "admin.ts");`;
    expect(readNextConfigLiterals([list, push, usage].join('\n'))).toEqual({
      pageExtensions: ['tsx', 'ts', 'admin.tsx', 'admin.ts'],
      conditionalPageExtensions: ['admin.tsx', 'admin.ts'],
    });
  });

  it.each([
    ['a block', `if (dev) {\n  pageExtensions.push('dev.tsx');\n}`],
    ['the next line', `if (dev)\r\npageExtensions.push('dev.tsx');`],
    ['&&', `dev && pageExtensions.push('dev.tsx');`],
  ])('treats a push in %s as conditional', (_name, push) => {
    expect(readNextConfigLiterals([list, push, usage].join('\n')).conditionalPageExtensions).toEqual(['dev.tsx']);
  });

  it('does not mark an unconditional push', () => {
    const text = [list, `pageExtensions.push('mdx');`, usage].join('\n');
    expect(readNextConfigLiterals(text)).toEqual({ pageExtensions: ['tsx', 'ts', 'mdx'] });
  });

  it.each([
    ['a push of a variable', `pageExtensions.push(extra);`],
    ['another kind of change', `pageExtensions.unshift('mdx');`],
    ['a reassignment', `pageExtensions = ['mdx'];`],
  ])('reads no pageExtensions after %s', (_name, change) => {
    expect(readNextConfigLiterals([list, change, usage].join('\n'))).toEqual({});
  });

  it('returns {} for a config without either key', () => {
    expect(readNextConfigLiterals(`export default {};`)).toEqual({});
  });

  it('ignores keys on commented-out lines', () => {
    const text = `export default {\n  // basePath: '/old',\n  // pageExtensions: ['mdx'],\n};`;
    expect(readNextConfigLiterals(text)).toEqual({});
  });

  it.todo('ignores keys inside block comments (needs the AST, M2)');
});
