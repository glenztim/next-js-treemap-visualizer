import * as vscode from 'vscode';
import { isWebviewMessage, type HostMessage } from '@nextmap/shared';
import type { AnalysisService } from './analysisService';
import { openInEditor } from './openInEditor';
import type { NextProject } from './projectDetector';

/** One webview panel per project. */
export class MapPanels {
  private readonly panels = new Map<string, vscode.WebviewPanel>();

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly analysis: AnalysisService,
  ) {}

  show(project: NextProject): void {
    const rootPath = project.rootUri.fsPath;
    const existing = this.panels.get(rootPath);
    if (existing) {
      existing.reveal();
      return;
    }

    const webviewRoot = vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview');
    const panel = vscode.window.createWebviewPanel(
      'nextMap', `Next.js map: ${project.name}`, vscode.ViewColumn.One,
      { enableScripts: true, localResourceRoots: [webviewRoot] },
    );
    this.panels.set(rootPath, panel);

    // Posting to a disposed panel throws, and an analysis can outlive its panel.
    let disposed = false;
    const send = (message: HostMessage) => {
      if (!disposed) {
        void panel.webview.postMessage(message);
      }
    };
    const sendLatest = () => {
      const model = this.analysis.latest(rootPath);
      if (model) {
        send({ type: 'model', model });
      }
    };
    const analyze = async () => {
      send({ type: 'status', state: 'analyzing' });
      try {
        const model = await this.analysis.analyze(rootPath);
        if (model) {
          send({ type: 'model', model });
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        send({ type: 'status', state: 'error', message });
      }
    };

    panel.webview.onDidReceiveMessage((message: unknown) => {
      if (!isWebviewMessage(message)) {
        return;
      }
      if (message.type === 'openFile') {
        void openInEditor(project.rootUri, message.file, message.line);
      } else if (message.type === 'refresh') {
        void analyze();
      } else {
        // 'ready': sent on first load and again whenever a hidden webview is rebuilt.
        sendLatest();
      }
    });
    panel.onDidChangeViewState(() => {
      if (panel.visible) {
        sendLatest();
      }
    });
    panel.onDidDispose(() => {
      disposed = true;
      this.panels.delete(rootPath);
      this.analysis.cancel(rootPath);
    });

    // The listener must be registered before the HTML loads, or `ready` could be missed.
    panel.webview.html = html(panel.webview, webviewRoot);
    void analyze();
  }
}

function html(webview: vscode.Webview, root: vscode.Uri): string {
  const uri = (file: string) => webview.asWebviewUri(vscode.Uri.joinPath(root, file));
  const nonce = crypto.randomUUID();
  const csp = webview.cspSource;

  // script-src also allows cspSource so that modules imported by index.js (Vite chunks) can load.
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none'; style-src ${csp}; img-src ${csp} data:; script-src 'nonce-${nonce}' ${csp};">
  <link rel="stylesheet" href="${uri('index.css')}">
</head>
<body>
  <div id="root"></div>
  <script type="module" nonce="${nonce}" src="${uri('index.js')}"></script>
</body>
</html>`;
}
