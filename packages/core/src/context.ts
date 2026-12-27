import type { Diagnostic } from '@nextmap/shared';
import type { Parser } from './extract/Parser.js';
import { createTypeScriptParser } from './extract/typescriptParser.js';
import type { FileSystem } from './fs/FileSystem.js';

/** Everything an analysis run needs. No global state in core (rule 8). */
export interface AnalyzeContext {
  readonly fs: FileSystem;
  readonly parser: Parser;
  /** Check with `ctx.signal.throwIfAborted()` in loops that touch many files. */
  readonly signal: AbortSignal;
  readonly diagnostics: Diagnostic[];
}

export function createContext(options: { fs: FileSystem; parser?: Parser; signal?: AbortSignal }): AnalyzeContext {
  return {
    fs: options.fs,
    parser: options.parser ?? createTypeScriptParser(),
    signal: options.signal ?? new AbortController().signal,
    diagnostics: [],
  };
}
