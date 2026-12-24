import * as vscode from 'vscode';

export function activate(context: vscode.ExtensionContext) {
  // use the command ID that's already in your package.json
  const command = vscode.commands.registerCommand('my-ext.helloWorld', () => {
    const root = vscode.Uri.joinPath(context.extensionUri, 'dist', 'webview');
    const panel = vscode.window.createWebviewPanel(
      'myView', 'My View', vscode.ViewColumn.One,
      { enableScripts: true, localResourceRoots: [root] }
    );

    const uri = (file: string) =>
      panel.webview.asWebviewUri(vscode.Uri.joinPath(root, file));
    const nonce = crypto.randomUUID();

    panel.webview.html = `<!DOCTYPE html>
<html>
<head>
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none'; style-src ${panel.webview.cspSource}; script-src 'nonce-${nonce}';">
  <link rel="stylesheet" href="${uri('index.css')}">
</head>
<body>
  <div id="root"></div>
  <script type="module" nonce="${nonce}" src="${uri('index.js')}"></script>
</body>
</html>`;

    panel.webview.onDidReceiveMessage((msg) => {
      if (msg.type === 'hello') vscode.window.showInformationMessage(msg.text);
    });
  });

  context.subscriptions.push(command);
}