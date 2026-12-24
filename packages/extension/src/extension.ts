import * as vscode from 'vscode';

export function activate(context: vscode.ExtensionContext) {
  // The ID must match "contributes.commands" in package.json.
  const command = vscode.commands.registerCommand('nextMap.show', () => {
    const root = vscode.Uri.joinPath(context.extensionUri, 'dist', 'webview');
    const panel = vscode.window.createWebviewPanel(
      'nextMap', 'Next.js map', vscode.ViewColumn.One,
      { enableScripts: true, localResourceRoots: [root] }
    );

    const uri = (file: string) =>
      panel.webview.asWebviewUri(vscode.Uri.joinPath(root, file));
    const nonce = crypto.randomUUID();
    const csp = panel.webview.cspSource;

    // script-src also allows cspSource so that modules imported by index.js (Vite chunks) can load.
    panel.webview.html = `<!DOCTYPE html>
<html>
<head>
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none'; style-src ${csp}; img-src ${csp} data:; script-src 'nonce-${nonce}' ${csp};">
  <link rel="stylesheet" href="${uri('index.css')}">
</head>
<body>
  <div id="root"></div>
  <script type="module" nonce="${nonce}" src="${uri('index.js')}"></script>
</body>
</html>`;

    panel.webview.onDidReceiveMessage((msg) => {
      if (msg.type === 'hello') {
        vscode.window.showInformationMessage(msg.text);
      }
    });
  });

  context.subscriptions.push(command);
}
