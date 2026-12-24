import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createNodeFileSystem } from './nodeFileSystem.js';
import { joinPath, toPosixPath } from './paths.js';

const fixture = toPosixPath(fileURLToPath(new URL('../../../../fixtures/basic-app', import.meta.url)));

describe('createNodeFileSystem', () => {
  const fs = createNodeFileSystem();

  it('reads a fixture file', async () => {
    const text = await fs.readFile(joinPath(fixture, 'package.json'));
    expect(JSON.parse(text).name).toBe('basic-app');
  });

  it('lists a directory with kinds', async () => {
    const entries = await fs.readDir(fixture);
    expect(entries).toContainEqual({ name: 'app', kind: 'directory' });
    expect(entries).toContainEqual({ name: 'package.json', kind: 'file' });
  });

  it('returns undefined for a missing path', async () => {
    await expect(fs.stat(joinPath(fixture, 'does-not-exist'))).resolves.toBeUndefined();
  });
});
