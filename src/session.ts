/* The transcription session: which sample is being typed, and into which
 * file. Shell: it holds that state, reads the files, listens for edits, and
 * hands what it knows to the pure core (core/view.ts, core/panel.ts), whose
 * answers it passes on to the sidebar, the editor's marks and the status
 * bar. It decides nothing about the check itself.
 *
 * The check runs whenever a sample is chosen, whatever the sidebar shows,
 * so the marks stay while the learner types with the sidebar closed.
 */

import * as vscode from 'vscode';

import { LANGUAGES, languageOf, SAMPLE_EXTENSIONS, typingLanguageId, type Language } from './core/languages';
import { checkTranscription } from './core/check';
import { panelState, type PanelInput, type PanelRequest } from './core/panel';
import {
  folderOrder,
  initiallyTicked,
  join,
  queueStep,
  startFolder,
  typedState,
  type FolderEntry,
  type Queue,
  type Typed,
} from './core/queue';
import { misplaced, relativeTo, sampleDetail, typingPath, type Sample } from './core/samples';
import { javascriptPlan, type SketchFolder, type SketchScript } from './core/sketch';
import { pluginConfig } from './core/typeScriptPlugin';
import { transcriptionView, type TranscriptionView } from './core/view';
import { EditorMarks } from './marks';
import { PanelView } from './panelView';
import type { Runner } from './run';
import type { TypeScriptServer } from './typeScriptServer';

const SAMPLE_KEY = 'transcribe.sample';
const QUEUE_KEY = 'transcribe.queue';
const MAX_FOLDER_FILES = 2000;
const SKIP = '**/{node_modules,.venv,venv,__pycache__,.git,target,_build}/**';
const SAMPLE_GLOB = `**/*.{${SAMPLE_EXTENSIONS.map((e) => e.slice(1)).join(',')}}`;
const MAX_SAMPLES = 1000;

interface Current {
  sample: vscode.Uri;
  language: Language;
  typing: vscode.Uri;
  /** The sample, relative to the workspace, or its full path outside it. */
  samplePath: string;
  typingPath: string;
  /** The sample's text, or why it could not be read. */
  sampleText: string | { error: string };
  /** The typed file's text on disk, for when it is not open. */
  typedOnDisk: string;
}

/** The parts the session drives, so a test can look at what it shows. */
export interface Outputs {
  marks: EditorMarks;
  panel: PanelView;
  status: vscode.StatusBarItem;
  runner: Runner;
  /** Where hovers in a JavaScript or TypeScript file being typed come from. */
  typeScript: TypeScriptServer;
}

function folders(): { samples: string; typing: string } {
  const config = vscode.workspace.getConfiguration('transcribe');
  return { samples: config.get('samplesFolder', 'samples'), typing: config.get('typingFolder', 'transcriptions') };
}

function workspaceFolder(): vscode.WorkspaceFolder | undefined {
  return vscode.workspace.workspaceFolders?.[0];
}

/** `uri` relative to the workspace folder, or null outside it. */
function workspacePath(uri: vscode.Uri): string | null {
  const folder = workspaceFolder();
  if (!folder || folder.uri.scheme !== uri.scheme || folder.uri.authority !== uri.authority) return null;
  const base = folder.uri.path.replace(/\/+$/, '');
  return uri.path.startsWith(`${base}/`) ? uri.path.slice(base.length + 1) : null;
}

const fileName = (uri: vscode.Uri): string => uri.path.split('/').pop()!;
const parentPath = (path: string): string => path.split('/').slice(0, -1).join('/');

async function pathExists(uri: vscode.Uri | null): Promise<boolean> {
  if (!uri) return false;
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch {
    return false;
  }
}

async function readText(uri: vscode.Uri): Promise<string> {
  return new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
}

/** The text of `uri` as the editor has it if it is open, else on disk, or
 *  null if there is none. */
async function currentText(uri: vscode.Uri): Promise<string | null> {
  const doc = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString());
  if (doc) return doc.getText();
  try {
    return await readText(uri);
  } catch {
    return null;
  }
}

export class Session implements vscode.Disposable {
  private current: Current | null = null;
  private samples: Sample[] = [];
  private showPicker = false;
  private lastView: TranscriptionView | null = null;
  private folderSetup: { folder: string; entries: FolderEntry[]; ticked: Set<string> } | null = null;
  private queue: Queue | null;
  private readonly subscriptions: vscode.Disposable[] = [];
  private samplesWatcher: vscode.Disposable | undefined;
  private sampleWatcher: vscode.Disposable | undefined;

  constructor(
    private readonly state: vscode.Memento,
    private readonly out: Outputs,
  ) {
    this.queue = state.get<Queue>(QUEUE_KEY) ?? null;
    this.subscriptions.push(
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (!this.current) return;
        const uri = e.document.uri.toString();
        if (uri === this.current.typing.toString()) this.render();
        else if (uri === this.current.sample.toString()) {
          this.current.sampleText = e.document.getText();
          this.render();
        }
      }),
      vscode.workspace.onDidOpenTextDocument((doc) => void this.adoptTyping(doc)),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration('transcribe.samplesFolder')) void this.loadSamples();
      }),
      vscode.workspace.onDidChangeWorkspaceFolders(() => void this.loadSamples()),
    );
  }

  /** Picks up the sample chosen last time, and lists the samples. */
  async start(): Promise<void> {
    const saved = this.state.get<string>(SAMPLE_KEY);
    await this.loadSamples();
    if (saved) await this.choose(vscode.Uri.parse(saved), { open: false, quiet: true });
    else this.render();
  }

  // ---- Choosing ----

  /** Starts typing `sample`, in its own file, which is made empty if it is
   *  new and otherwise picked up where it was left. */
  async choose(sample: vscode.Uri, { open = true, quiet = false } = {}): Promise<void> {
    const folder = workspaceFolder();
    if (!folder) {
      if (!quiet) void vscode.window.showErrorMessage('Open a folder first: Transcribe keeps what you type in it.');
      return;
    }
    const language = languageOf(fileName(sample));
    if (!language) {
      if (!quiet) {
        const names = LANGUAGES.map((l) => l.name);
        void vscode.window.showWarningMessage(
          `Transcribe can’t read ${fileName(sample)}: it reads ${names.slice(0, -1).join(', ')} and ${names.at(-1)}.`,
        );
      }
      return;
    }
    const samplePath = workspacePath(sample);
    const path = typingPath({ path: samplePath, name: fileName(sample) }, folders());
    if (path === null) {
      if (!quiet && samplePath !== null) void this.misplaced(sample, samplePath, (home) => this.choose(home));
      return;
    }
    let sampleText: Current['sampleText'];
    try {
      sampleText = await readText(sample);
    } catch (err) {
      if (quiet) return;
      sampleText = { error: `Could not read ${fileName(sample)}: ${(err as Error).message}` };
    }
    const typing = vscode.Uri.joinPath(folder.uri, ...path.split('/'));
    const typedOnDisk = await this.ensureFile(typing);

    const previous = this.current;
    this.current = { sample, language, typing, samplePath: samplePath ?? sample.fsPath, typingPath: path, sampleText, typedOnDisk };
    this.showPicker = false;
    this.folderSetup = null;
    await this.state.update(SAMPLE_KEY, sample.toString());
    this.watchSample(sample);
    // Before the file is given its typing language, so the TypeScript server
    // never reads it with its typing aids on.
    await this.out.typeScript.configure(pluginConfig({ language: language.id, path: typing.fsPath }));
    if (previous && previous.typing.toString() !== typing.toString()) await this.releaseTyping(previous);
    for (const doc of vscode.workspace.textDocuments) await this.adoptTyping(doc);
    if (open) await this.openTyping();
    this.render();
  }

  /** Lets the learner pick any file, in a language Transcribe reads, to type. */
  async chooseFile(): Promise<void> {
    const bare = (extensions: readonly string[]): string[] => extensions.map((e) => e.slice(1));
    const [file] =
      (await vscode.window.showOpenDialog({
        canSelectMany: false,
        openLabel: 'Transcribe',
        filters: {
          'All programs': bare(SAMPLE_EXTENSIONS),
          ...Object.fromEntries(LANGUAGES.map((l) => [l.name, bare(l.extensions)])),
        },
        defaultUri: workspaceFolder()?.uri,
      })) ?? [];
    if (file) await this.choose(file);
  }

  /** The typed file's text, making it, empty, if it is not there. */
  private async ensureFile(uri: vscode.Uri): Promise<string> {
    try {
      return await readText(uri);
    } catch {
      await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(uri, '..'));
      await vscode.workspace.fs.writeFile(uri, new Uint8Array());
      return '';
    }
  }

  // ---- The file being typed ----

  async openTyping(): Promise<vscode.TextEditor | undefined> {
    if (!this.current) return undefined;
    const doc = await vscode.workspace.openTextDocument(this.current.typing);
    const adopted = await this.adoptTyping(doc);
    return vscode.window.showTextDocument(adopted, { preview: false });
  }

  /** Shows the sample's own file if the learner's copy is in front, and
   *  their copy otherwise. */
  async switchFile(): Promise<void> {
    const { current } = this;
    if (!current) return;
    const front = vscode.window.activeTextEditor?.document.uri.toString();
    if (front === current.typing.toString()) await vscode.window.showTextDocument(current.sample, { preview: false });
    else await this.openTyping();
  }

  /** Gives the file being typed its own language, its language's
   *  transcription twin, so the editor's typing aids are off for it. Returns
   *  the document, as it is after that. */
  private async adoptTyping(doc: vscode.TextDocument): Promise<vscode.TextDocument> {
    const { current } = this;
    if (!current || doc.uri.toString() !== current.typing.toString()) return doc;
    const id = typingLanguageId(current.language);
    return doc.languageId === id ? doc : vscode.languages.setTextDocumentLanguage(doc, id);
  }

  /** Hands a file no longer being typed back to its own language. */
  private async releaseTyping({ typing, language }: Current): Promise<void> {
    const doc = vscode.workspace.textDocuments.find((d) => d.uri.toString() === typing.toString());
    if (doc?.languageId === typingLanguageId(language)) await vscode.languages.setTextDocumentLanguage(doc, language.id);
  }

  private typedText(): string {
    const { current } = this;
    if (!current) return '';
    const doc = vscode.workspace.textDocuments.find((d) => d.uri.toString() === current.typing.toString());
    return doc ? doc.getText() : current.typedOnDisk;
  }

  /** Empties the file being typed, as an edit, so Undo brings it back. */
  async restart(): Promise<void> {
    if (!this.current) return;
    const editor = await this.openTyping();
    if (!editor) return;
    const doc = editor.document;
    const edit = new vscode.WorkspaceEdit();
    edit.delete(doc.uri, new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)));
    await vscode.workspace.applyEdit(edit);
    this.render();
  }

  async run(): Promise<void> {
    const { current } = this;
    if (!current) return;
    const doc = vscode.workspace.textDocuments.find((d) => d.uri.toString() === current.typing.toString());
    if (doc?.isDirty) await doc.save();
    const text = this.typedText();
    let plan = current.language.run(current.typing.fsPath);
    if (plan.kind === 'javascript') {
      plan = javascriptPlan(await this.sketchFolder(current, text), plan.file, fileName(current.sample));
    }
    await this.out.runner.run(plan, current.typing, vscode.Uri.joinPath(current.sample, '..'));
  }

  /** The sample's folder, as running it as a p5.js sketch needs: its
   *  `index.html`, and its JavaScript files, each with the learner's copy
   *  of it, `typed` for the one being typed. */
  private async sketchFolder(current: Current, typed: string): Promise<SketchFolder> {
    const folder = vscode.Uri.joinPath(current.sample, '..');
    let entries: [string, vscode.FileType][] = [];
    try {
      entries = await vscode.workspace.fs.readDirectory(folder);
    } catch {
      // Not a folder that can be read: the sample alone.
    }
    const main = fileName(current.sample);
    const names = entries.filter(([, type]) => type & vscode.FileType.File).map(([name]) => name);
    const scripts = await Promise.all(
      [...new Set([main, ...names.filter((name) => languageOf(name)?.id === 'javascript')])].map(
        async (name): Promise<SketchScript | null> => {
          if (name === main) {
            const sample = typeof current.sampleText === 'string' ? current.sampleText : '';
            return { name, sample, typed };
          }
          const file = vscode.Uri.joinPath(folder, name);
          const sample = await currentText(file);
          return sample === null ? null : { name, sample, typed: await this.typedCopy(file) };
        },
      ),
    );
    const html = names.find((name) => name.toLowerCase() === 'index.html');
    return {
      html: html ? await currentText(vscode.Uri.joinPath(folder, html)) : null,
      scripts: scripts.filter((s) => s !== null),
    };
  }

  /** The learner's copy of `sample`, if they have started one. */
  private async typedCopy(sample: vscode.Uri): Promise<string | null> {
    const folder = workspaceFolder();
    const path = typingPath({ path: workspacePath(sample), name: fileName(sample) }, folders());
    if (!folder || path === null) return null;
    return currentText(vscode.Uri.joinPath(folder.uri, ...path.split('/')));
  }

  // ---- A whole folder ----

  /** The file in the workspace at `path`, relative to it. */
  private workspaceUri(path: string): vscode.Uri | null {
    const folder = workspaceFolder();
    return folder ? vscode.Uri.joinPath(folder.uri, ...path.split('/')) : null;
  }

  /** Where the file at `path`, relative to the workspace, is typed or copied
   *  to; null if it is in the typing folder itself. */
  private copyUri(path: string): vscode.Uri | null {
    const copy = typingPath({ path, name: path.split('/').pop()! }, folders());
    return copy === null ? null : this.workspaceUri(copy);
  }

  /** Says why `uri`, at `path` in the typing folder, can't be transcribed,
   *  and offers the way on that `misplaced` decides: transcribing its
   *  sample, or moving it to where its sample goes. Either then carries on
   *  with `then`. */
  private async misplaced(uri: vscode.Uri, path: string, then: (home: vscode.Uri) => Promise<void>): Promise<void> {
    const homeOf = (p: string): vscode.Uri | null => this.workspaceUri(p);
    const { samples, typing } = folders();
    const guess = misplaced(path, { samples, typing }, false).action;
    const homeExists = guess !== null && (await pathExists(homeOf(guess.home)));
    const { message, action } = misplaced(path, { samples, typing }, homeExists);
    const picked = await vscode.window.showWarningMessage(message, ...(action ? [action.label] : []));
    if (!action || picked !== action.label) return;
    const home = homeOf(action.home)!;
    if (action.kind === 'move') {
      const moved = await this.moveToSamples(uri);
      if (!moved) return;
    }
    await then(home);
  }

  /** Moves `uri`, a file or folder in the typing folder, to its sample's
   *  place under the samples folder, if nothing is there yet. The new place,
   *  or null if it could not be moved. */
  async moveToSamples(uri: vscode.Uri): Promise<vscode.Uri | null> {
    const path = workspacePath(uri);
    const action = path === null ? null : misplaced(path, folders(), false).action;
    const home = action && this.workspaceUri(action.home);
    if (!home) return null;
    try {
      await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(home, '..'));
      await vscode.workspace.fs.rename(uri, home, { overwrite: false });
      return home;
    } catch (err) {
      void vscode.window.showErrorMessage(`Could not move ${fileName(uri)}: ${(err as Error).message}`);
      return null;
    }
  }

  /** Lists the files of `uri`, a folder, for the learner to tick the ones
   *  to type. */
  async setupFolder(uri: vscode.Uri): Promise<void> {
    const folder = workspacePath(uri);
    if (folder === null) {
      void vscode.window.showWarningMessage('Transcribe can only transcribe a folder inside the workspace.');
      return;
    }
    if (this.copyUri(join(folder, 'x')) === null) {
      void this.misplaced(uri, folder, (home) => this.setupFolder(home));
      return;
    }
    const files = await vscode.workspace.findFiles(new vscode.RelativePattern(uri, '**/*'), SKIP, MAX_FOLDER_FILES);
    const entries = await Promise.all(
      files.map(async (file): Promise<FolderEntry | null> => {
        const path = relativeTo(folder, workspacePath(file) ?? '');
        if (path === null) return null;
        const program = languageOf(fileName(file)) !== null;
        return { path, program, typed: await this.typedOf(file, program) };
      }),
    );
    const listed = entries.filter((e) => e !== null);
    if (listed.length === 0) {
      void vscode.window.showInformationMessage(`${fileName(uri)} has no files to transcribe.`);
      return;
    }
    const byPath = new Map(listed.map((e) => [e.path, e]));
    const ordered = folderOrder([...byPath.keys()]).map((p) => byPath.get(p)!);
    this.folderSetup = { folder, entries: ordered, ticked: initiallyTicked(ordered, folder, this.queue) };
    this.render();
    await vscode.commands.executeCommand(`${PanelView.id}.focus`);
  }

  /** How far the copy of `file` has got: for a program, as checked; for
   *  another file, whether it is there. */
  private async typedOf(file: vscode.Uri, program: boolean): Promise<Typed> {
    const path = workspacePath(file);
    const copy = path === null ? null : this.copyUri(path);
    const typed = copy && (await currentText(copy));
    if (typed === null || typed === undefined) return 'none';
    const language = languageOf(fileName(file));
    if (!program || !language) return 'done';
    const sample = (await currentText(file)) ?? '';
    return typedState(true, checkTranscription(language, sample, typed).state);
  }

  /** Copies the folder's unticked files, queues the ticked ones, and opens
   *  the first not yet typed. */
  async startFolder(ticked: readonly string[]): Promise<void> {
    const setup = this.folderSetup;
    if (!setup) return;
    const start = startFolder(setup.folder, setup.entries, new Set(ticked));
    let copied = 0;
    for (const path of start.copy) {
      const from = this.workspaceUri(path);
      const to = this.copyUri(path);
      if (!from || !to) continue;
      try {
        await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(to, '..'));
        await vscode.workspace.fs.copy(from, to, { overwrite: false });
        copied++;
      } catch {
        // There after all, made since the list was: kept as it is.
      }
    }
    this.queue = start.queue;
    await this.state.update(QUEUE_KEY, this.queue ?? undefined);
    this.folderSetup = null;
    const kept = start.kept.length;
    const said = [
      copied > 0 && `copied ${copied} ${copied === 1 ? 'file' : 'files'}`,
      kept > 0 && `kept ${kept} already there`,
      start.queue && `${start.queue.files.length} to type`,
    ].filter(Boolean);
    if (said.length > 0) {
      const message = said.join(', ');
      void vscode.window.setStatusBarMessage(`Transcribe: ${message[0]!.toUpperCase()}${message.slice(1)}.`, 5000);
    }
    const first = start.first && this.workspaceUri(start.first);
    if (first) await this.choose(first);
    else this.render();
  }

  cancelFolder(): void {
    this.folderSetup = null;
    this.render();
  }

  /** Goes to the file before (-1) or after (1) the one being typed in the queue. */
  async stepQueue(step: -1 | 1): Promise<void> {
    const target = queueStep(this.queue, this.current?.samplePath ?? null, step);
    const uri = target && this.workspaceUri(target);
    if (uri) await this.choose(uri);
    else if (this.queue) {
      void vscode.window.setStatusBarMessage(`Transcribe: that is the ${step === 1 ? 'last' : 'first'} file in the queue.`, 3000);
    }
  }

  /** Lets the learner go to any file in the queue, each shown with how far it is typed. */
  async pickFromQueue(): Promise<void> {
    const { queue } = this;
    if (!queue) return;
    const icons: Record<Typed, string> = { none: '$(circle-large-outline)', started: '$(edit)', done: '$(pass-filled)' };
    const items = await Promise.all(
      queue.files.map(async (path) => {
        const uri = this.workspaceUri(path)!;
        const typed = await this.typedOf(uri, true);
        const within = relativeTo(queue.folder, path) ?? path;
        return {
          label: `${icons[typed]} ${within}`,
          description: path === this.current?.samplePath ? 'typing now' : typed === 'done' ? 'typed' : undefined,
          uri,
        };
      }),
    );
    const picked = await vscode.window.showQuickPick(items, { placeHolder: `The queue for ${queue.folder || 'the workspace'}` });
    if (picked) await this.choose(picked.uri);
  }

  async endQueue(): Promise<void> {
    this.queue = null;
    await this.state.update(QUEUE_KEY, undefined);
    this.render();
  }

  // ---- The samples ----

  private async loadSamples(): Promise<void> {
    const folder = workspaceFolder();
    this.samplesWatcher?.dispose();
    if (!folder) {
      this.samples = [];
      this.render();
      return;
    }
    const pattern = new vscode.RelativePattern(folder, `${folders().samples.replace(/\/+$/, '')}/${SAMPLE_GLOB}`);
    const watcher = vscode.workspace.createFileSystemWatcher(pattern);
    const reload = (): void => void this.loadSamples();
    watcher.onDidCreate(reload);
    watcher.onDidDelete(reload);
    watcher.onDidChange(reload);
    this.samplesWatcher = watcher;

    const files = await vscode.workspace.findFiles(pattern, SKIP, MAX_SAMPLES);
    this.samples = await Promise.all(
      files.map(async (uri): Promise<Sample> => {
        const text = await readText(uri).catch(() => '');
        const detail = sampleDetail(languageOf(fileName(uri))!, text);
        return { path: workspacePath(uri) ?? uri.fsPath, title: fileName(uri), detail };
      }),
    );
    this.render();
  }

  /** Re-reads the sample when it changes on disk; edits in an open editor
   *  arrive as document changes instead. */
  private watchSample(sample: vscode.Uri): void {
    this.sampleWatcher?.dispose();
    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(vscode.Uri.joinPath(sample, '..'), fileName(sample)),
    );
    const reread = async (): Promise<void> => {
      if (!this.current || this.current.sample.toString() !== sample.toString()) return;
      this.current.sampleText = await readText(sample).catch((err: Error) => ({
        error: `Could not read ${fileName(sample)}: ${err.message}`,
      }));
      this.render();
    };
    watcher.onDidChange(reread);
    watcher.onDidCreate(reread);
    watcher.onDidDelete(reread);
    this.sampleWatcher = watcher;
  }

  // ---- What the sidebar asks for ----

  handle(request: PanelRequest): void {
    switch (request.type) {
      case 'ready':
        return;
      case 'choose': {
        const folder = workspaceFolder();
        const uri = folder ? vscode.Uri.joinPath(folder.uri, ...request.path.split('/')) : vscode.Uri.file(request.path);
        void this.choose(uri);
        return;
      }
      case 'chooseFile':
        void this.chooseFile();
        return;
      case 'showPicker':
        this.setShowPicker(true);
        return;
      case 'showSample':
        this.setShowPicker(false);
        void this.openTyping();
        return;
      case 'run':
        void this.run();
        return;
      case 'openSettings':
        void vscode.commands.executeCommand('workbench.action.openSettings', 'transcribe');
        return;
      case 'setupFolder': {
        const uri = this.workspaceUri(request.path);
        if (uri) void this.setupFolder(uri);
        return;
      }
      case 'startFolder':
        void this.startFolder(request.ticked);
        return;
      case 'cancelFolder':
        this.cancelFolder();
        return;
      case 'queueStep':
        void this.stepQueue(request.step);
        return;
      case 'queuePick':
        void this.pickFromQueue();
        return;
      case 'endQueue':
        void this.endQueue();
        return;
    }
  }

  setShowPicker(show: boolean): void {
    this.showPicker = show;
    if (show) this.folderSetup = null;
    this.render();
  }

  // ---- Showing ----

  /** The latest check, for tests. */
  get view(): TranscriptionView | null {
    return this.lastView;
  }

  /** The queue, for tests. */
  get queued(): Queue | null {
    return this.queue;
  }

  get typingUri(): vscode.Uri | null {
    return this.current?.typing ?? null;
  }

  private render(): void {
    const { current } = this;
    const view =
      current && typeof current.sampleText === 'string'
        ? transcriptionView(current.language, current.sampleText, this.typedText())
        : null;
    this.lastView = view;
    void vscode.commands.executeCommand('setContext', 'transcribe.active', current !== null);
    void vscode.commands.executeCommand('setContext', 'transcribe.queued', this.queue !== null);

    if (current && view) this.out.marks.show(current.typing, view);
    else this.out.marks.clear();

    const input: PanelInput = {
      hasWorkspace: workspaceFolder() !== undefined,
      samplesFolder: folders().samples,
      samples: this.samples,
      showPicker: this.showPicker,
      folderSetup: this.folderSetup,
      typingFolder: folders().typing,
      queue: this.queue,
      current: current && {
        samplePath: current.samplePath,
        title: fileName(current.sample),
        folder: parentPath(current.samplePath),
        typingPath: current.typingPath,
        view: view ?? (current.sampleText as { error: string }),
      },
    };
    this.out.panel.show(panelState(input));
    this.showStatus(view);
  }

  private showStatus(view: TranscriptionView | null): void {
    const { status } = this.out;
    if (!this.current || !view) {
      status.hide();
      return;
    }
    const icon = view.state === 'error' ? '$(error)' : view.state === 'done' ? '$(pass-filled)' : '$(edit)';
    status.text = `${icon} ${view.summary}`;
    status.tooltip = `Transcribing ${fileName(this.current.sample)}: ${view.message}`;
    status.show();
  }

  dispose(): void {
    this.samplesWatcher?.dispose();
    this.sampleWatcher?.dispose();
    for (const s of this.subscriptions) s.dispose();
  }
}
