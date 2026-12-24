#!/usr/bin/env node
// Usage: node packages/core/dist/cli.js analyze <path-to-next-app> > routes.json
// JSON goes to stdout; usage errors and the diagnostics summary go to stderr.
import { resolve } from 'node:path';
import { toPosixPath } from './fs/paths.js';
import { analyzeRoutes } from './index.js';

const USAGE = 'Usage: node packages/core/dist/cli.js analyze <path-to-next-app>';

async function main(args: string[]): Promise<number> {
  const [command, target] = args;
  if (command !== 'analyze' || target === undefined) {
    console.error(USAGE);
    return 2;
  }

  const root = toPosixPath(resolve(target));
  const result = await analyzeRoutes(root);

  process.stdout.write(JSON.stringify(result, null, 2) + '\n');

  if (result.diagnostics.length > 0) {
    console.error(`${result.diagnostics.length} diagnostic(s):`);
    for (const d of result.diagnostics) {
      console.error(`  ${d.severity} ${d.code}${d.file ? ` (${d.file})` : ''}: ${d.message}`);
    }
  }
  if (!result.config.isNext) {
    console.error(`${root} does not look like a Next.js project (no "next" dependency).`);
    return 1;
  }
  return 0;
}

main(process.argv.slice(2)).then(
  (code) => { process.exitCode = code; },
  (error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  },
);
