import type { Diagnostic } from '@nextmap/shared';
import type { AnalyzeContext } from './context.js';

/** Errors never abort an analysis (rule 7): record them here instead of throwing. */
export function addDiagnostic(ctx: AnalyzeContext, diagnostic: Diagnostic): void {
  ctx.diagnostics.push(diagnostic);
}
