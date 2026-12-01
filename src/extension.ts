/* Wiring: makes the session and the parts it drives, and registers the
 * commands. Each command is a one-line call into the session.
 */

import * as vscode from 'vscode';

import { SAMPLE_EXTENSIONS } from './core/languages';
import { EditorMarks } from './marks';
import { PanelView } from './panelView';
import { Runner } from './run';
import { Session } from './session';
import { SketchView } from './sketchView';
import { TypeScriptServer } from './typeScriptServer';
import { toggleAutocomplete, watchAutocomplete } from './typingAids';

/** What the end-to-end tests reach into. */
export interface TranscribeTestApi {
  session: Session;
  panel: PanelView;
  sketches: SketchView;
}

export function activate(context: vscode.ExtensionContext): TranscribeTestApi {
  const media = vscode.Uri.joinPath(context.extensionUri, 'media');
  const marks = new EditorMarks(media);
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  status.name = 'Transcribe';
  status.command = `${PanelView.id}.focus`;
  const sketches = new SketchView(context.extensionUri);
  const runner = new Runner(sketches);

  let session: Session | undefined;
  const panel = new PanelView(context.extensionUri, (request) => session?.handle(request));
  session = new Session(context.workspaceState, { marks, panel, status, runner, typeScript: new TypeScriptServer() });
  const s = session;
  // For the menus that offer to transcribe a file of a language it reads.
  void vscode.commands.executeCommand('setContext', 'transcribe.extensions', SAMPLE_EXTENSIONS);

  context.subscriptions.push(
    marks,
    status,
    sketches,
    runner,
    s,
    vscode.window.registerWebviewViewProvider(PanelView.id, panel),
    vscode.commands.registerCommand('transcribe.chooseSample', async () => {
      s.setShowPicker(true);
      await vscode.commands.executeCommand(`${PanelView.id}.focus`);
    }),
    vscode.commands.registerCommand('transcribe.transcribeFile', async (uri?: vscode.Uri) => {
      const file = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (file) await s.choose(file);
      else await s.chooseFile();
      await vscode.commands.executeCommand(`${PanelView.id}.focus`);
      await s.openTyping();
    }),
    vscode.commands.registerCommand('transcribe.restart', () => s.restart()),
    vscode.commands.registerCommand('transcribe.openTyping', () => s.openTyping()),
    vscode.commands.registerCommand('transcribe.run', () => s.run()),
    vscode.commands.registerCommand('transcribe.switchFile', () => s.switchFile()),
    vscode.commands.registerCommand('transcribe.transcribeFolder', async (uri?: vscode.Uri) => {
      const [folder] = uri
        ? [uri]
        : ((await vscode.window.showOpenDialog({
            canSelectFiles: false,
            canSelectFolders: true,
            openLabel: 'Transcribe',
            defaultUri: vscode.workspace.workspaceFolders?.[0]?.uri,
          })) ?? []);
      if (folder) await s.setupFolder(folder);
    }),
    vscode.commands.registerCommand('transcribe.nextInQueue', () => s.stepQueue(1)),
    vscode.commands.registerCommand('transcribe.previousInQueue', () => s.stepQueue(-1)),
    vscode.commands.registerCommand('transcribe.pickFromQueue', () => s.pickFromQueue()),
    vscode.commands.registerCommand('transcribe.endQueue', () => s.endQueue()),
    vscode.commands.registerCommand('transcribe.toggleAutocomplete', () => toggleAutocomplete()),
    watchAutocomplete(),
  );
  void s.start();
  return { session: s, panel, sketches };
}

export function deactivate(): void {}
