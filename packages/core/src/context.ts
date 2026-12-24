import type { Diagnostic } from '@nextmap/shared';
import type { FileSystem } from './fs/FileSystem.js';

/** Everything an analysis run needs. No global state in core (rule 8). */
export interface AnalyzeContext {
  readonly fs: FileSystem;
  /** Check with `ctx.signal.throwIfAborted()` in loops that touch many files. */
  readonly signal: AbortSignal;
  readonly diagnostics: Diagnostic[];
}

export function createContext(options: { fs: FileSystem; signal?: AbortSignal }): AnalyzeContext {
  return {
    fs: options.fs,
    signal: options.signal ?? new AbortController().signal,
    diagnostics: [],
  };
}
