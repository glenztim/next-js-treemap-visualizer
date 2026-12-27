import * as vscode from 'vscode';
import { analyzeProject, toPosixPath } from '@nextmap/core';
import type { ProjectModel } from '@nextmap/shared';

/** Runs the analyzer and remembers the latest model per project root. */
export class AnalysisService {
  private readonly running = new Map<string, AbortController>();
  private readonly models = new Map<string, ProjectModel>();

  latest(rootPath: string): ProjectModel | undefined {
    return this.models.get(rootPath);
  }

  /** Resolves to undefined if a newer run (or cancel) replaced this one. */
  async analyze(rootPath: string): Promise<ProjectModel | undefined> {
    this.cancel(rootPath);
    const controller = new AbortController();
    this.running.set(rootPath, controller);

    try {
      const model = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Window, title: 'Next.js map: analysing…' },
        () => analyzeProject(toPosixPath(rootPath), { signal: controller.signal }),
      );
      if (controller.signal.aborted) {
        return undefined;
      }
      this.models.set(rootPath, model);
      return model;
    } catch (error) {
      if (controller.signal.aborted) {
        return undefined;
      }
      throw error;
    }
  }

  cancel(rootPath: string): void {
    this.running.get(rootPath)?.abort();
  }
}
