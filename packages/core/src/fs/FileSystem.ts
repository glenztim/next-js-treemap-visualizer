// All I/O in core goes through this interface (CLAUDE.md, rule 5), so tests can use an
// in-memory filesystem and the extension could later back it with vscode.workspace.fs.
//
// Paths here are ABSOLUTE POSIX paths ("C:/Users/me/app/page.tsx" or "/repo/app/page.tsx").
// Absolute, because a tsconfig `extends` can point outside the project root (monorepos).
// Everything that leaves discovery is converted to project-relative paths.
//
// The interface is async (Node and VS Code file APIs are async). TypeScript module resolution
// (M2) needs a sync host; that will be answered from the file list discovery already collected.

export interface DirEntry {
  name: string;
  kind: 'file' | 'directory';
}

export interface FileStat {
  kind: 'file' | 'directory';
}

export interface FileSystem {
  /** Reads a UTF-8 text file. Rejects if the file does not exist. */
  readFile(path: string): Promise<string>;
  /** Lists the direct children of a directory (unsorted). Rejects if it does not exist. */
  readDir(path: string): Promise<DirEntry[]>;
  /** Returns undefined if nothing exists at `path`. */
  stat(path: string): Promise<FileStat | undefined>;
}
