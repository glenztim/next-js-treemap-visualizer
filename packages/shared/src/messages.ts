// Messages between the extension host and the webview (CLAUDE.md, rule 9). The `type` field is the
// tag of a discriminated union: after checking it, TypeScript knows which other fields exist.
import type { FileId, ProjectModel } from './model.js';

export type HostMessage =
  | { type: 'model'; model: ProjectModel }
  | { type: 'status'; state: 'analyzing' }
  | { type: 'status'; state: 'error'; message: string };

export type WebviewMessage =
  /** The webview has loaded and can receive messages. */
  | { type: 'ready' }
  | { type: 'openFile'; file: FileId; line: number }
  | { type: 'refresh' };

/** Checks a message from the webview at runtime. Types alone guarantee nothing across postMessage. */
export function isWebviewMessage(value: unknown): value is WebviewMessage {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const { type, file, line } = value as Record<string, unknown>;
  if (type === 'ready' || type === 'refresh') {
    return true;
  }
  return type === 'openFile' && typeof file === 'string' && Number.isInteger(line) && (line as number) >= 1;
}

/**
 * True if `path` is a relative path that cannot leave the folder it is resolved against
 * (CLAUDE.md, rule 10).
 */
export function isSafeRelativePath(path: string): boolean {
  if (path === '' || path.includes('\0') || /^([\\/]|[a-zA-Z]:)/.test(path)) {
    return false;
  }
  return !path.split(/[\\/]/).includes('..');
}
