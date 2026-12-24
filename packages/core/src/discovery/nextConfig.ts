export interface NextConfigLiterals {
  pageExtensions?: string[];
  basePath?: string;
}

/** File names Next.js looks for, in order. */
export const NEXT_CONFIG_FILES = ['next.config.js', 'next.config.mjs', 'next.config.ts', 'next.config.mts'] as const;

/**
 * Static look at next.config text: picks up `pageExtensions: [ '...', ... ]` and
 * `basePath: '...'` only when they are written as literals. NEVER evaluate the file
 * (it is arbitrary code). Anything non-literal is simply not reported.
 * M1: text/regex is fine. M2 may switch this to the AST.
 */
export function readNextConfigLiterals(configText: string): NextConfigLiterals {
  throw new Error('TODO(M1): readNextConfigLiterals');
}
