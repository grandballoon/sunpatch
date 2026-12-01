/* The panel a p5.js sketch is drawn in, beside the editor. Shell: it makes
 * the panel and gives it the page core/sketch.ts builds. Running the sketch
 * again builds the page again, which starts the sketch over.
 */

import * as vscode from 'vscode';

import { sketchPage, type SketchDocument } from './core/sketch';

export class SketchView implements vscode.Disposable {
  static readonly viewType = 'transcribe.sketch';
  private panel: vscode.WebviewPanel | undefined;
  private folder: string | undefined;

  constructor(private readonly extensionUri: vscode.Uri) {}

  /** The panel, while it is open, for tests. */
  get shown(): vscode.WebviewPanel | undefined {
    return this.panel;
  }

  /** Draws the sketch `document` describes, whose sample is in `folder`, so
   *  that its images, stylesheets and libraries are found there. */
  show({ title, document }: { title: string; document: SketchDocument }, folder: vscode.Uri): void {
    const dist = vscode.Uri.joinPath(this.extensionUri, 'dist');
    // A panel's resource roots are fixed when it is made, so a sketch in
    // another folder needs a new panel.
    if (this.panel && this.folder !== folder.toString()) this.panel.dispose();
    if (!this.panel) {
      const panel = vscode.window.createWebviewPanel(
        SketchView.viewType,
        title,
        { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
        { enableScripts: true, localResourceRoots: [dist, folder] },
      );
      panel.onDidDispose(() => {
        if (this.panel === panel) this.panel = undefined;
      });
      this.panel = panel;
      this.folder = folder.toString();
    }
    const { webview } = this.panel;
    const p5 = (file: string): string => webview.asWebviewUri(vscode.Uri.joinPath(dist, file)).toString();
    this.panel.title = `Sketch: ${title}`;
    webview.html = sketchPage({
      title,
      document,
      p5: { 1: p5('p5-v1.min.js'), 2: p5('p5.min.js') },
      base: `${webview.asWebviewUri(folder).toString()}/`,
      cspSource: webview.cspSource,
      nonce: Array.from({ length: 32 }, () => Math.floor(Math.random() * 36).toString(36)).join(''),
    });
    // The nonce is new each time, so the page is always new and the sketch
    // starts over.
    this.panel.reveal(this.panel.viewColumn, true);
  }

  dispose(): void {
    this.panel?.dispose();
  }
}
