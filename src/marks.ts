/* The check's marks in the editor: a tick in the glyph margin of each line
 * typed right, and for the mistake a cross on its line, a squiggle under
 * what is wrong, and an entry in the Problems view. Shell: it applies what
 * view.ts worked out, and nothing else.
 */

import * as vscode from 'vscode';

import type { Pos, TranscriptionView } from './core/view';

interface Shown {
  uri: string;
  okLines: number[];
  mistakeLine: number | null;
}

const toPosition = (p: Pos): vscode.Position => new vscode.Position(p.line, p.ch);
const lineRange = (line: number): vscode.Range => new vscode.Range(line, 0, line, 0);

export class EditorMarks implements vscode.Disposable {
  private readonly diagnostics = vscode.languages.createDiagnosticCollection('Transcribe');
  private readonly ok: vscode.TextEditorDecorationType;
  private readonly wrong: vscode.TextEditorDecorationType;
  private readonly subscriptions: vscode.Disposable[];
  private shown: Shown | null = null;

  constructor(media: vscode.Uri) {
    this.ok = vscode.window.createTextEditorDecorationType({
      gutterIconPath: vscode.Uri.joinPath(media, 'ok.svg'),
      gutterIconSize: '80%',
    });
    this.wrong = vscode.window.createTextEditorDecorationType({
      gutterIconPath: vscode.Uri.joinPath(media, 'wrong.svg'),
      gutterIconSize: '80%',
      overviewRulerColor: new vscode.ThemeColor('editorError.foreground'),
      overviewRulerLane: vscode.OverviewRulerLane.Right,
    });
    // An editor shown again is a new editor, without the decorations.
    this.subscriptions = [vscode.window.onDidChangeVisibleTextEditors(() => this.decorate())];
  }

  show(uri: vscode.Uri, view: TranscriptionView): void {
    const { mistake } = view;
    const diagnostic =
      mistake &&
      Object.assign(
        new vscode.Diagnostic(
          new vscode.Range(toPosition(mistake.start), toPosition(mistake.end)),
          mistake.message,
          vscode.DiagnosticSeverity.Error,
        ),
        { source: 'Transcribe' },
      );
    if (this.shown && this.shown.uri !== uri.toString()) this.diagnostics.clear();
    this.diagnostics.set(uri, diagnostic ? [diagnostic] : []);
    this.shown = { uri: uri.toString(), okLines: view.okLines, mistakeLine: mistake?.start.line ?? null };
    this.decorate();
  }

  clear(): void {
    this.shown = null;
    this.diagnostics.clear();
    this.decorate();
  }

  private decorate(): void {
    for (const editor of vscode.window.visibleTextEditors) {
      const mine = this.shown !== null && editor.document.uri.toString() === this.shown.uri;
      editor.setDecorations(this.ok, mine ? this.shown!.okLines.map(lineRange) : []);
      const wrong = mine && this.shown!.mistakeLine !== null ? [lineRange(this.shown!.mistakeLine)] : [];
      editor.setDecorations(this.wrong, wrong);
    }
  }

  dispose(): void {
    this.diagnostics.dispose();
    this.ok.dispose();
    this.wrong.dispose();
    for (const s of this.subscriptions) s.dispose();
  }
}
