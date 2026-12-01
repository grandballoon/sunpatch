/* The sidebar's webview: hosts the page (webview/panel.ts), hands it each
 * PanelState, and passes on what the learner asks for. It holds the last
 * state so a page that is shown again, and so built again, has it at once.
 */

import * as vscode from 'vscode';

import { panelUpdate, type PanelRequest, type PanelState, type PanelUpdate } from './core/panel';

export class PanelView implements vscode.WebviewViewProvider {
  static readonly id = 'transcribe.panel';
  private view: vscode.WebviewView | undefined;
  private state: PanelState | null = null;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly onRequest: (request: PanelRequest) => void,
  ) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    const dist = vscode.Uri.joinPath(this.extensionUri, 'dist');
    const media = vscode.Uri.joinPath(this.extensionUri, 'media');
    view.webview.options = { enableScripts: true, localResourceRoots: [dist, media] };
    view.webview.html = page(view.webview, dist, media);
    view.webview.onDidReceiveMessage((request: PanelRequest) => {
      if (request.type === 'ready' && this.state) this.post({ type: 'state', state: this.state });
      this.onRequest(request);
    });
    view.onDidDispose(() => {
      if (this.view === view) this.view = undefined;
    });
  }

  /** The state last shown, for tests. */
  get shown(): PanelState | null {
    return this.state;
  }

  show(state: PanelState): void {
    const update = panelUpdate(this.state, state);
    this.state = state;
    this.post(update);
  }

  private post(update: PanelUpdate): void {
    void this.view?.webview.postMessage(update);
  }
}

function page(webview: vscode.Webview, dist: vscode.Uri, media: vscode.Uri): string {
  const nonce = Array.from({ length: 32 }, () => Math.floor(Math.random() * 36).toString(36)).join('');
  const script = webview.asWebviewUri(vscode.Uri.joinPath(dist, 'panel.js'));
  const style = webview.asWebviewUri(vscode.Uri.joinPath(media, 'panel.css'));
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${style}">
  <title>Transcribe</title>
</head>
<body>
  <section id="picker" hidden>
    <button id="back-to-sample" class="link" type="button" hidden></button>
    <div id="search-field">
      <input id="search" type="search" placeholder="Search samples" aria-label="Search samples" spellcheck="false">
    </div>
    <div id="list"></div>
    <button id="choose-file" class="secondary" type="button">Transcribe another file…</button>
  </section>
  <section id="folder" hidden>
    <header class="header">
      <div id="folder-crumb" class="crumb"></div>
      <div id="folder-title" class="title"></div>
    </header>
    <p id="folder-hint" class="hint"></p>
    <div id="folder-bulk">
      <button id="tick-all" class="link" type="button">Type all</button>
      <span aria-hidden="true">·</span>
      <button id="tick-none" class="link" type="button">Copy all</button>
    </div>
    <ul id="folder-list" aria-label="The folder’s files"></ul>
    <footer id="folder-actions">
      <p id="folder-summary"></p>
      <div class="buttons">
        <button id="folder-start" class="primary" type="button">Start</button>
        <button id="folder-cancel" class="secondary" type="button">Cancel</button>
      </div>
    </footer>
  </section>
  <section id="sample" hidden>
    <nav id="queue" aria-label="The queue" hidden>
      <button id="queue-previous" class="icon" type="button" title="Previous file in the queue" aria-label="Previous file">‹</button>
      <button id="queue-where" class="where" type="button" title="Go to a file in the queue"></button>
      <button id="queue-next" class="icon" type="button" title="Next file in the queue" aria-label="Next file">›</button>
      <button id="queue-end" class="icon" type="button" title="End the queue" aria-label="End the queue">×</button>
    </nav>
    <header id="sample-header" class="header">
      <div id="crumb" class="crumb"></div>
      <div id="title" class="title"></div>
    </header>
    <div id="status">
      <p id="message"></p>
      <div id="meter"><div id="meter-fill"></div></div>
      <div id="done-actions" class="buttons">
        <button id="run" class="primary" type="button" hidden>Run it</button>
        <button id="next-file" class="secondary" type="button" hidden>Next file →</button>
      </div>
    </div>
    <div id="code" tabindex="0" aria-label="The sample"></div>
  </section>
  <script nonce="${nonce}" src="${script}"></script>
</body>
</html>`;
}
