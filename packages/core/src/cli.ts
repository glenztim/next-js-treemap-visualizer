#!/usr/bin/env node
// Usage: node packages/core/dist/cli.js analyze <path-to-next-app> [--out <file>]
// Without --out the model JSON goes to stdout. Use --out rather than `>` on Windows, where
// PowerShell may re-encode redirected output. Errors and the diagnostics summary go to stderr.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { toPosixPath } from './fs/paths.js';
import { analyzeProject } from './index.js';

const USAGE = 'Usage: node packages/core/dist/cli.js analyze <path-to-next-app> [--out <file>]';

async function main(args: string[]): Promise<number> {
  const [command, target, flag, out] = args;
  const validFlags = flag === undefined || (flag === '--out' && out !== undefined);
  if (command !== 'analyze' || target === undefined || !validFlags) {
    console.error(USAGE);
    return 2;
  }

  const root = toPosixPath(resolve(target));
  const model = await analyzeProject(root);
  const json = JSON.stringify(model, null, 2) + '\n';

  if (out === undefined) {
    process.stdout.write(json);
  } else {
    await mkdir(dirname(resolve(out)), { recursive: true });
    await writeFile(out, json, 'utf8');
    console.error(`Wrote ${out}`);
  }

  if (model.diagnostics.length > 0) {
    console.error(`${model.diagnostics.length} diagnostic(s):`);
    for (const d of model.diagnostics) {
      console.error(`  ${d.severity} ${d.code}${d.file ? ` (${d.file})` : ''}: ${d.message}`);
    }
  }
  return model.diagnostics.some((d) => d.code === 'discovery/not-next') ? 1 : 0;
}

main(process.argv.slice(2)).then(
  (code) => { process.exitCode = code; },
  (error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  },
);
