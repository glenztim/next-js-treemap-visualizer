export interface NextInfo {
  /** package.json "name", if present. */
  name?: string;
  /** true if "next" is in dependencies or devDependencies. */
  isNext: boolean;
  /** The version range as written ("16.3.0", "^15.1.0"); undefined if not a Next project. */
  nextVersion?: string;
}

/**
 * Reads the Next.js facts from package.json text. Pure.
 * Returns undefined if the text is not valid JSON (the caller turns that into a diagnostic).
 */
export function readNextInfo(packageJsonText: string): NextInfo | undefined {
  throw new Error('TODO(M1): readNextInfo');
}
