import * as vscode from 'vscode';
import { readNextInfo } from '@nextmap/core';

export interface NextProject {
  rootUri: vscode.Uri;
  name: string;
}

/** Every folder in the workspace whose package.json depends on "next". Detection only. */
export async function findNextProjects(): Promise<NextProject[]> {
  const candidates = await vscode.workspace.findFiles('**/package.json', '**/{node_modules,.next,dist,out}/**');
  const projects: NextProject[] = [];
  for (const uri of candidates) {
    // The analyzer reads from disk, so virtual workspaces are not supported.
    if (uri.scheme !== 'file') {
      continue;
    }
    const info = readNextInfo(new TextDecoder().decode(await vscode.workspace.fs.readFile(uri)));
    if (info?.isNext) {
      const rootUri = vscode.Uri.joinPath(uri, '..');
      projects.push({ rootUri, name: info.name ?? vscode.workspace.asRelativePath(rootUri) });
    }
  }
  return projects.sort((a, b) => a.rootUri.fsPath.localeCompare(b.rootUri.fsPath));
}

/** Asks only when there is more than one. undefined if there is none or the user cancels. */
export async function pickProject(projects: NextProject[]): Promise<NextProject | undefined> {
  if (projects.length <= 1) {
    return projects[0];
  }
  const picked = await vscode.window.showQuickPick(
    projects.map((project) => ({ label: project.name, description: project.rootUri.fsPath, project })),
    { placeHolder: 'Which Next.js project?' },
  );
  return picked?.project;
}
