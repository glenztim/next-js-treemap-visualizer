import * as vscode from 'vscode';
import { isSafeRelativePath } from '@nextmap/shared';

/** Opens `file` (project-relative, sent by the webview, so untrusted) beside the map. */
export async function openInEditor(rootUri: vscode.Uri, file: string, line: number): Promise<void> {
  if (!isSafeRelativePath(file)) {
    return;
  }
  const uri = vscode.Uri.joinPath(rootUri, ...file.split('/'));
  // VS Code lines are 0-based, ours are 1-based.
  const position = new vscode.Position(line - 1, 0);
  try {
    await vscode.window.showTextDocument(uri, {
      viewColumn: vscode.ViewColumn.Beside,
      selection: new vscode.Range(position, position),
    });
  } catch {
    void vscode.window.showWarningMessage(`Next.js map: could not open ${file}.`);
  }
}
