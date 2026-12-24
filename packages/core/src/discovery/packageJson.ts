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
  let parsed: unknown;
  try {
    // Some Windows editors start files with an invisible "byte order mark" JSON.parse rejects.
    parsed = JSON.parse(packageJsonText.replace(/^\uFEFF/, ''));
  } catch {
    return undefined;
  }
  if (!isObject(parsed)) {
    return undefined;
  }

  const version = [parsed.dependencies, parsed.devDependencies]
    .map((dependencies) => (isObject(dependencies) ? dependencies.next : undefined))
    .find((value) => typeof value === 'string');

  return {
    name: typeof parsed.name === 'string' ? parsed.name : undefined,
    isNext: version !== undefined,
    nextVersion: version,
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
