// Rasf as an editor of VS Code: "Open With… > Rasf" on a JSON, XML, YAML,
// Markdown or text file shows it in Rasf, in a page inside the tab. VS Code
// keeps the file: it saves it, marks it unsaved and undoes. The page shows the
// text and sends each change back (see shared/sync.ts).

import * as vscode from 'vscode';
import {
  toPageText,
  type DirectionMode,
  type FromPage,
  type PageCommand,
  type ToPage,
} from './shared/sync.ts';

const VIEW_TYPE = 'rasf.editor';

/** The open Rasf tabs, so that a command reaches the one in front. */
const pages = new Set<vscode.WebviewPanel>();

function nonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let value = '';
  for (let i = 0; i < 32; i++) value += chars.charAt(Math.floor(Math.random() * chars.length));
  return value;
}

function pageHtml(webview: vscode.Webview, root: vscode.Uri): string {
  const base = vscode.Uri.joinPath(root, 'dist', 'webview');
  const script = webview.asWebviewUri(vscode.Uri.joinPath(base, 'main.js'));
  const style = webview.asWebviewUri(vscode.Uri.joinPath(base, 'main.css'));
  const once = nonce();
  // The editor writes its own style elements (fonts, colours), hence 'unsafe-inline' for styles.
  const policy = [
    "default-src 'none'",
    `img-src ${webview.cspSource} data:`,
    `font-src ${webview.cspSource}`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${once}'`,
  ].join('; ');
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${style.toString()}">
</head>
<body>
<div id="editor"></div>
<script type="module" nonce="${once}" src="${script.toString()}"></script>
</body>
</html>`;
}

const fileName = (uri: vscode.Uri): string => uri.path.split('/').pop() ?? '';

class RasfEditorProvider implements vscode.CustomTextEditorProvider {
  constructor(private readonly root: vscode.Uri) {}

  resolveCustomTextEditor(document: vscode.TextDocument, panel: vscode.WebviewPanel): void {
    const webview = panel.webview;
    webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.root, 'dist', 'webview')],
    };
    webview.html = pageHtml(webview, this.root);
    pages.add(panel);

    const send = (message: ToPage): void => {
      void webview.postMessage(message);
    };
    const sendText = (): void => {
      send({ type: 'text', text: toPageText(document.getText()), version: document.version });
    };

    // Edits from the page are applied one after another, each from the
    // version the page made it from.
    let queue: Promise<void> = Promise.resolve();
    let applying = false;
    const applyEdit = async (message: Extract<FromPage, { type: 'edit' }>): Promise<void> => {
      if (message.version !== document.version) {
        sendText();
        return;
      }
      const edit = new vscode.WorkspaceEdit();
      const range = new vscode.Range(
        document.validatePosition(new vscode.Position(message.from.line, message.from.character)),
        document.validatePosition(new vscode.Position(message.to.line, message.to.character)),
      );
      edit.replace(document.uri, range, message.insert);
      applying = true;
      try {
        if (!(await vscode.workspace.applyEdit(edit))) sendText();
      } finally {
        applying = false;
      }
    };

    const subscriptions = [
      webview.onDidReceiveMessage((message: FromPage) => {
        if (message.type === 'ready') {
          const config = vscode.workspace.getConfiguration('editor', document.uri);
          send({
            type: 'init',
            text: toPageText(document.getText()),
            version: document.version,
            fileName: fileName(document.uri),
            language: vscode.env.language.startsWith('ar') ? 'ar' : 'en',
            fontSize: config.get<number>('fontSize') ?? 15,
            readOnly: vscode.workspace.fs.isWritableFileSystem(document.uri.scheme) === false,
          });
        } else if (message.type === 'edit') {
          queue = queue.then(() => applyEdit(message)).catch(() => sendText());
        }
      }),
      vscode.workspace.onDidChangeTextDocument((event) => {
        if (event.document.uri.toString() !== document.uri.toString()) return;
        if (event.contentChanges.length === 0) return;
        // A change the page made is already in the page.
        if (!applying) sendText();
      }),
    ];

    panel.onDidDispose(() => {
      pages.delete(panel);
      for (const subscription of subscriptions) subscription.dispose();
    });
  }
}

/** Sends a command to the Rasf tab in front. */
function toActivePage(command: PageCommand): void {
  for (const panel of pages) {
    if (panel.active) void panel.webview.postMessage({ type: 'command', command } satisfies ToPage);
  }
}

const direction = (mode: DirectionMode) => () => toActivePage({ name: 'direction', mode });

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      VIEW_TYPE,
      new RasfEditorProvider(context.extensionUri),
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
    vscode.commands.registerCommand('rasf.open', (uri?: vscode.Uri) => {
      const target = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (target) void vscode.commands.executeCommand('vscode.openWith', target, VIEW_TYPE);
    }),
    vscode.commands.registerCommand('rasf.directionLeft', direction('left')),
    vscode.commands.registerCommand('rasf.directionAuto', direction('auto')),
    vscode.commands.registerCommand('rasf.directionRight', direction('right')),
    vscode.commands.registerCommand('rasf.toggleFields', () =>
      toActivePage({ name: 'toggleFields' }),
    ),
    vscode.commands.registerCommand('rasf.toggleInvisibles', () =>
      toActivePage({ name: 'toggleInvisibles' }),
    ),
  );
}

export function deactivate(): void {
  // Nothing to stop: the tabs close with VS Code.
}
