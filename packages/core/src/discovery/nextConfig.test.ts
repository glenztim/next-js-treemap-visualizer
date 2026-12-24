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

  it('returns {} for a config without either key', () => {
    expect(readNextConfigLiterals(`export default {};`)).toEqual({});
  });

  it.todo('ignores commented-out keys (probably needs the AST, M2)');
});
