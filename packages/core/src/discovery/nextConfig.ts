export interface NextConfigLiterals {
  /** Every extension the config can end up with, conditional ones included. */
  pageExtensions?: string[];
  /** The part of pageExtensions that is only added under a condition. */
  conditionalPageExtensions?: string[];
  basePath?: string;
}

/** File names Next.js looks for, in order. */
export const NEXT_CONFIG_FILES = ['next.config.js', 'next.config.mjs', 'next.config.ts', 'next.config.mts'] as const;

/** True if the config sets `pageExtensions` at all, readable or not. */
export function mentionsPageExtensions(configText: string): boolean {
  return /\bpageExtensions\b/.test(withoutCommentLines(configText));
}

/**
 * Drops lines that are only a `//` comment. Block comments stay: telling them apart from
 * strings such as '/api/**' needs a real parser.
 */
function withoutCommentLines(text: string): string {
  return text.replace(/^\s*\/\/.*$/gm, '');
}

/**
 * Static look at next.config text. NEVER evaluate the file (it is arbitrary code).
 * - `pageExtensions`: a literal list, or a variable of the same name declared as a literal list,
 *   plus the literals pushed onto it (see readPageExtensions).
 * - `basePath`: a literal string.
 * Anything else is simply not reported.
 * M1: text/regex is fine. M2 may switch this to the AST.
 */
export function readNextConfigLiterals(configText: string): NextConfigLiterals {
  const text = withoutCommentLines(configText);
  const result: NextConfigLiterals = { ...readPageExtensions(text) };

  // The lookahead after the closing quote rejects computed values such as '/docs' + suffix.
  const basePath = /\bbasePath\s*:\s*(['"`])([^'"`$\n]*)\1(?=\s*(?:[,}]|\/[/*]|$))/.exec(text)?.[2];
  if (basePath !== undefined) {
    result.basePath = basePath;
  }

  return result;
}

type PageExtensions = Pick<NextConfigLiterals, 'pageExtensions' | 'conditionalPageExtensions'>;

/** Returns {} unless every extension can be read: a partial list would hide routes silently. */
function readPageExtensions(text: string): PageExtensions {
  // Written directly: `pageExtensions: ['tsx', 'mdx']`.
  const direct = /\bpageExtensions\s*:\s*\[([^\]]*)\]/.exec(text)?.[1];
  if (direct !== undefined) {
    const extensions = readStringList(direct);
    return extensions ? { pageExtensions: extensions } : {};
  }

  // Built in a variable: `const pageExtensions = [...]`, then maybe `pageExtensions.push(...)`.
  const declared = /\b(?:const|let|var)\s+pageExtensions\s*(?::[^=\n]*)?=\s*\[([^\]]*)\]/.exec(text)?.[1];
  const base = declared === undefined ? undefined : readStringList(declared);
  // Give up if the config uses something else, or changes the list in a way not handled here.
  const usesOtherValue = /(?<!(?:const|let|var)\s+)\bpageExtensions\s*:(?!\s*pageExtensions\b)/.test(text);
  const changedOtherwise =
    /\bpageExtensions\.(?:unshift|splice|pop|shift)\b/.test(text) ||
    (text.match(/\bpageExtensions\s*(?::[^=\n]*)?=(?!=)/g)?.length ?? 0) > 1;
  if (!base || usesOtherValue || changedOtherwise) {
    return {};
  }

  const all = [...base];
  const conditional: string[] = [];
  for (const push of text.matchAll(/\bpageExtensions\.push\(([^)]*)\)/g)) {
    const pushed = readStringList(push[1] ?? '');
    if (!pushed) {
      return {};
    }
    all.push(...pushed);
    if (!isTopLevelStatement(text.slice(0, push.index))) {
      conditional.push(...pushed);
    }
  }

  return conditional.length > 0
    ? { pageExtensions: all, conditionalPageExtensions: conditional }
    : { pageExtensions: all };
}

/** `'tsx', "ts",` → ['tsx', 'ts']; undefined if empty or if any item is not a plain string. */
function readStringList(list: string): string[] | undefined {
  const items = list
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
  const strings = items.map((item) => /^(['"`])([\w.-]+)\1$/.exec(item)?.[2]);
  return strings.length > 0 && strings.every((value) => value !== undefined) ? strings : undefined;
}

/**
 * Is the statement following `before` certain to run? Only if it starts an unindented line and is
 * not the body of a brace-less `if`/`else`. When in doubt the answer is no.
 */
function isTopLevelStatement(before: string): boolean {
  return (before === '' || before.endsWith('\n')) && !/(?:\)|\belse)\s*$/.test(before);
}
