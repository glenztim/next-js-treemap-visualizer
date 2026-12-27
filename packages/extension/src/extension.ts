import * as vscode from 'vscode';
import { AnalysisService } from './analysisService';
import { MapPanels } from './mapPanel';
import { findNextProjects, pickProject } from './projectDetector';

export function activate(context: vscode.ExtensionContext) {
  const panels = new MapPanels(context.extensionUri, new AnalysisService());

  // The ID must match "contributes.commands" in package.json.
  const command = vscode.commands.registerCommand('nextMap.show', async () => {
    const projects = await findNextProjects();
    if (projects.length === 0) {
      void vscode.window.showInformationMessage(
        'Next.js map: no package.json that depends on "next" in this workspace.',
      );
      return;
    }
    const project = await pickProject(projects);
    if (project) {
      panels.show(project);
    }
  });

  context.subscriptions.push(command);
}
