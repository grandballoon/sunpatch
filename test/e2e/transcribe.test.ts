/* Transcribe inside a real VS Code.
 *
 * The headless suite proves the check; this proves the wiring. Each test
 * drives the extension as a learner would, through its commands and the
 * editor's own `type` command (the path a key press takes, auto-indent
 * included), and then looks at what a learner would see: the file, the
 * squiggle and its message, and what the sidebar shows.
 */
import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';

import type { TranscribeTestApi } from '../../src/extension';

let api: TranscribeTestApi;

function workspaceUri(...path: string[]): vscode.Uri {
  return vscode.Uri.joinPath(vscode.workspace.workspaceFolders![0]!.uri, ...path);
}

/** Waits for something the extension does in response to an event, rather
 *  than guessing how long it takes. */
async function until(what: string, condition: () => boolean, ms = 5_000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > deadline) assert.fail(`Timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

async function type(text: string): Promise<void> {
  for (const line of text.split(/(\n)/)) {
    if (line) await vscode.commands.executeCommand('type', { text: line });
  }
}

function typed(): string {
  return vscode.window.activeTextEditor!.document.getText();
}

function diagnostics(): vscode.Diagnostic[] {
  return vscode.languages.getDiagnostics(api.session.typingUri!);
}

suite('Transcribe', () => {
  suiteSetup(async () => {
    const extension = vscode.extensions.getExtension<TranscribeTestApi>('lukeconley.transcribe')!;
    api = await extension.activate();
    await until('the samples to be listed', () => {
      const shown = api.panel.shown;
      return shown?.mode === 'picker' && shown.groups.length === 6;
    });
  });

  test('lists the samples by folder', () => {
    const shown = api.panel.shown;
    assert.ok(shown?.mode === 'picker');
    assert.deepEqual(
      shown.groups.map((g) => [g.folder, g.samples.map((s) => [s.path, s.detail])]),
      [
        ['', [['samples/hello.py', 'Say hello to someone.']]],
        ['loops', [['samples/loops/count.py', 'for n in range(3):']]],
        ['p5js', [['samples/p5js/dot.js', 'A dot.']]],
        ['p5js/balls', [['samples/p5js/balls/ball.js', 'A ball that falls.'], ['samples/p5js/balls/sketch.js', 'Balls.']]],
        ['rust', [['samples/rust/hello.rs', 'Say hello.']]],
        ['three', [['samples/three/scene.ts', 'A mesh.']]],
      ],
    );
  });

  test('choosing a sample opens an empty file to type it into, without typing aids', async () => {
    await vscode.commands.executeCommand('transcribe.transcribeFile', workspaceUri('samples', 'hello.py'));
    const editor = vscode.window.activeTextEditor!;
    assert.equal(editor.document.uri.toString(), workspaceUri('transcriptions', 'hello.py').toString());
    assert.equal(editor.document.languageId, 'python-transcription');
    assert.equal(typed(), '');
    const shown = api.panel.shown;
    assert.ok(shown?.mode === 'sample' && shown.body.kind === 'ready');
    assert.equal(shown.body.state, 'empty');
    assert.equal(shown.typingPath, 'transcriptions/hello.py');

    // No closing bracket or quote is typed for the learner.
    await type('def greet(');
    assert.equal(typed(), 'def greet(');
    await until('the check', () => api.session.view?.state === 'typing');
    assert.deepEqual(diagnostics(), []);
  });

  test('a mistake is underlined and named, and goes once it is fixed', async () => {
    await type('nane');
    await until('the mistake', () => diagnostics().length === 1);
    const [mistake] = diagnostics();
    assert.equal(mistake!.message, 'Expected `m` in `name`, but found `n`.');
    assert.deepEqual(
      [mistake!.range.start.character, mistake!.range.end.character],
      ['def greet(na'.length, 'def greet(nane'.length],
    );
    const shown = api.panel.shown;
    assert.ok(shown?.mode === 'sample' && shown.body.kind === 'ready');
    assert.equal(shown.body.state, 'error');
    assert.equal(shown.body.lines[1]!.state, 'current');

    await vscode.commands.executeCommand('deleteLeft');
    await vscode.commands.executeCommand('deleteLeft');
    await until('the mistake to go', () => diagnostics().length === 0);
  });

  test('typing it through, with the editor indenting, matches the sample', async () => {
    await type('me):\n');
    assert.equal(typed(), 'def greet(name):\n    ', 'Enter after a colon indents');
    await type('print("Hello,", name)\n');
    await vscode.commands.executeCommand('deleteLeft');
    await type('greet("Ada")');
    await until('the sample to match', () => api.session.view?.state === 'done');
    assert.deepEqual(diagnostics(), []);
    const shown = api.panel.shown;
    assert.ok(shown?.mode === 'sample' && shown.body.kind === 'ready');
    assert.equal(shown.body.message, 'It matches the sample. Run it!');
    assert.deepEqual(api.session.view!.okLines, [0, 1, 2]);
  });

  test('starting over empties the file, and Undo brings it back', async () => {
    const before = typed();
    await vscode.commands.executeCommand('transcribe.restart');
    assert.equal(typed(), '');
    await until('the check', () => api.session.view?.state === 'empty');
    await vscode.commands.executeCommand('undo');
    assert.equal(typed(), before);
    await until('the check', () => api.session.view?.state === 'done');
  });

  test('choosing another sample, and coming back, picks up where it was', async () => {
    await vscode.commands.executeCommand('transcribe.transcribeFile', workspaceUri('samples', 'loops', 'count.py'));
    assert.equal(vscode.window.activeTextEditor!.document.uri.path.endsWith('transcriptions/loops/count.py'), true);
    await until('the check', () => api.session.view?.state === 'empty');
    const hello = vscode.workspace.textDocuments.find((d) => d.uri.path.endsWith('transcriptions/hello.py'));
    assert.equal(hello?.languageId, 'python', 'the file left behind is Python again');

    await vscode.commands.executeCommand('transcribe.transcribeFile', workspaceUri('samples', 'hello.py'));
    await until('the check', () => api.session.view?.state === 'done');
  });

  test('a file in the typing folder cannot be a sample', async () => {
    await vscode.commands.executeCommand('transcribe.transcribeFile', workspaceUri('transcriptions', 'hello.py'));
    assert.equal(api.session.typingUri!.path.endsWith('transcriptions/hello.py'), true);
    const shown = api.panel.shown;
    assert.ok(shown?.mode === 'sample');
    assert.equal(shown.title, 'hello.py');
  });

  test('another language: its own typing language, and its spacing is the learner’s', async () => {
    await vscode.commands.executeCommand('transcribe.transcribeFile', workspaceUri('samples', 'rust', 'hello.rs'));
    const editor = vscode.window.activeTextEditor!;
    assert.equal(editor.document.uri.path.endsWith('transcriptions/rust/hello.rs'), true);
    assert.equal(editor.document.languageId, 'rust-transcription');
    const hello = vscode.workspace.textDocuments.find((d) => d.uri.path.endsWith('transcriptions/hello.py'));
    assert.equal(hello?.languageId, 'python', 'the Python file left behind is Python again');

    await type('fn main() { println!("Hello, {}!", "Ada") }');
    await until('the mistake', () => diagnostics().length === 1);
    assert.equal(diagnostics()[0]!.message, 'Expected `;` after `)`, but found `}`.');
    await vscode.commands.executeCommand('deleteLeft');
    await type(';}');
    await until('the sample to match', () => api.session.view?.state === 'done');
    assert.deepEqual(diagnostics(), []);
  });

  test('in JavaScript and TypeScript, a name’s docs show on hover, from VS Code’s own TypeScript, and none of its typing aids', async function () {
    // The TypeScript server starts cold.
    this.timeout(150_000);
    await vscode.commands.executeCommand('transcribe.transcribeFile', workspaceUri('samples', 'three', 'scene.ts'));
    const doc = vscode.window.activeTextEditor!.document;
    assert.equal(doc.languageId, 'typescript-transcription');
    // Half typed: TypeScript, if it were asked, would say a `)` is missing.
    await type("import * as THREE from 'three';\n\nconst mesh = new THREE.Mesh(");
    await until('the sample to be part typed', () => api.session.view?.state === 'typing');

    // The hover is TypeScript's, from the stand-in for three.js in the workspace's node_modules.
    const mesh = doc.positionAt(doc.getText().lastIndexOf('Mesh') + 1);
    let hover = '';
    const hoverText = async () => {
      const hovers = await vscode.commands.executeCommand<vscode.Hover[]>('vscode.executeHoverProvider', doc.uri, mesh);
      hover = hovers.flatMap((h) => h.contents.map((c) => (typeof c === 'string' ? c : c.value))).join('\n');
    };
    const deadline = Date.now() + 60_000;
    while (!hover.includes('Constructs a new mesh.') && Date.now() < deadline) await hoverText();
    assert.match(hover, /Constructs a new mesh\./);

    // TypeScript has read the file, so any squiggle of its own would be in by now.
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    assert.deepEqual(diagnostics().filter((d) => d.source !== 'Transcribe'), [], 'no squiggles but the check’s');
    const end = doc.positionAt(doc.getText().length);
    const completions = await vscode.commands.executeCommand<vscode.CompletionList>('vscode.executeCompletionItemProvider', doc.uri, end);
    assert.deepEqual(completions.items.filter((c) => c.kind !== vscode.CompletionItemKind.Text), [], 'no suggestions but words');
    const help = await vscode.commands.executeCommand<vscode.SignatureHelp | undefined>('vscode.executeSignatureHelpProvider', doc.uri, end);
    assert.equal(help?.signatures.length ?? 0, 0, 'no signature help');

    // Handed back to TypeScript, it is an ordinary file, aids and all.
    await vscode.commands.executeCommand('transcribe.transcribeFile', workspaceUri('samples', 'hello.py'));
    const scene = vscode.workspace.textDocuments.find((d) => d.uri.toString() === doc.uri.toString())!;
    assert.equal(scene.languageId, 'typescript');
    await until('TypeScript’s own squiggle', () => vscode.languages.getDiagnostics(scene.uri).some((d) => d.source === 'ts'), 60_000);
  });

  test('a p5.js sketch runs in a panel beside the editor', async () => {
    await vscode.commands.executeCommand('transcribe.transcribeFile', workspaceUri('samples', 'p5js', 'dot.js'));
    assert.equal(vscode.window.activeTextEditor!.document.languageId, 'javascript-transcription');
    await type('function setup() { createCanvas(100, 100); } function draw() { circle(50, 50, 10); }');
    await until('the sample to match', () => api.session.view?.state === 'done');
    await vscode.commands.executeCommand('transcribe.run');
    await until('the sketch', () => api.sketches.shown !== undefined);
    assert.equal(api.sketches.shown!.title, 'Sketch: dot.js');
    assert.ok(api.sketches.shown!.webview.html.includes('circle(50, 50, 10);'));
  });

  test('a sketch of several files runs, as its index.html says, only what has been typed', async () => {
    await vscode.commands.executeCommand('transcribe.transcribeFile', workspaceUri('samples', 'p5js', 'balls', 'ball.js'));
    await type('class Ball {');
    await vscode.commands.executeCommand('transcribe.run');
    await until('the sketch', () => api.sketches.shown?.title === 'Sketch: ball.js');
    const html = api.sketches.shown!.webview.html;
    assert.ok(html.includes('p5-v1.min.js'), 'the p5.js the example was made for');
    assert.ok(html.includes('<link rel="stylesheet" href="style.css">'));
    assert.ok(html.includes('class Ball {\n</script>'), 'the typed copy, as it is');
    assert.ok(!html.includes('ball = new Ball(50);'), 'not the sample’s sketch, which is not typed yet');
    assert.ok(html.includes('Not typed yet, so not run: sketch.js'));
    assert.ok(html.includes(`<base href="${api.sketches.shown!.webview.asWebviewUri(workspaceUri('samples', 'p5js', 'balls'))}/">`));
  });

  test('a hotkey’s command switches between the sample and the copy being typed', async () => {
    const front = () => vscode.window.activeTextEditor!.document.uri.toString();
    assert.equal(front(), api.session.typingUri!.toString());
    await vscode.commands.executeCommand('transcribe.switchFile');
    assert.equal(front(), workspaceUri('samples', 'p5js', 'balls', 'ball.js').toString());
    assert.equal(vscode.window.activeTextEditor!.document.languageId, 'javascript', 'the sample is itself');
    await vscode.commands.executeCommand('transcribe.switchFile');
    assert.equal(front(), api.session.typingUri!.toString());
    assert.equal(vscode.window.activeTextEditor!.document.languageId, 'javascript-transcription');
  });

  test('autocomplete can be turned on, for the typing languages, and off again', async () => {
    const suggests = () =>
      vscode.workspace.getConfiguration('editor', { languageId: 'rust-transcription' }).get('quickSuggestions');
    assert.deepEqual(suggests(), { other: 'off', comments: 'off', strings: 'off' });
    await vscode.commands.executeCommand('transcribe.toggleAutocomplete');
    await until('autocomplete to be on', () => (suggests() as { other: string }).other === 'on');
    const python = vscode.workspace.getConfiguration('editor', { languageId: 'python-transcription' });
    assert.equal(python.get('autoClosingBrackets'), 'never', 'brackets stay unclosed');
    assert.equal(python.get('wordBasedSuggestions'), 'allDocuments');
    await vscode.commands.executeCommand('transcribe.toggleAutocomplete');
    await until('autocomplete to be off', () => (suggests() as { other: string }).other === 'off');
    assert.equal(
      vscode.workspace.getConfiguration('editor', { languageId: 'python-transcription' }).inspect('wordBasedSuggestions')
        ?.globalLanguageValue,
      undefined,
      'nothing is left in the user’s settings',
    );
  });

  test('a folder: tick the files to type, copy the rest, and step through the queue', async () => {
    const folder = workspaceUri('samples', 'p5js', 'balls');
    await vscode.commands.executeCommand('transcribe.transcribeFolder', folder);
    let shown = api.panel.shown;
    assert.ok(shown?.mode === 'folder');
    assert.deepEqual(
      shown.entries.map((e) => [e.path, e.program, e.typed, e.ticked]),
      [
        ['ball.js', true, 'started', true],
        ['index.html', false, 'none', false],
        ['sketch.js', true, 'none', true],
        ['style.css', false, 'none', false],
      ],
    );

    // What the sidebar sends when Start is clicked with both boxes ticked.
    api.session.handle({ type: 'startFolder', ticked: ['ball.js', 'sketch.js'] });
    await until('the queue', () => api.session.queued !== null);
    await until('the first file not typed', () => api.panel.shown?.mode === 'sample');
    assert.ok(api.session.typingUri?.path.endsWith('transcriptions/p5js/balls/ball.js'));
    const copied = await vscode.workspace.fs.readFile(workspaceUri('transcriptions', 'p5js', 'balls', 'index.html'));
    const original = await vscode.workspace.fs.readFile(workspaceUri('samples', 'p5js', 'balls', 'index.html'));
    assert.equal(new TextDecoder().decode(copied), new TextDecoder().decode(original));
    assert.equal(typed(), 'class Ball {', 'the copy begun is picked up');
    assert.deepEqual(api.session.queued?.files, ['samples/p5js/balls/ball.js', 'samples/p5js/balls/sketch.js']);
    shown = api.panel.shown;
    assert.ok(shown?.mode === 'sample');
    assert.deepEqual([shown.queue?.position, shown.queue?.total, shown.queue?.next], [1, 2, 'samples/p5js/balls/sketch.js']);

    // Run with only ball.js begun: the queued sketch.js is not typed, so it does not run.
    await vscode.commands.executeCommand('transcribe.run');
    await until('the sketch', () => api.sketches.shown?.title === 'Sketch: ball.js');
    const html = api.sketches.shown!.webview.html;
    assert.ok(html.includes('class Ball {\n</script>'));
    assert.ok(!html.includes('ball = new Ball(50);'), 'not the sample’s sketch.js');
    assert.ok(html.includes('Not typed yet, so not run: sketch.js'));

    await vscode.commands.executeCommand('transcribe.nextInQueue');
    await until('the next file', () => api.session.typingUri?.path.endsWith('balls/sketch.js') === true);
    await vscode.commands.executeCommand('transcribe.nextInQueue');
    assert.ok(api.session.typingUri?.path.endsWith('balls/sketch.js'), 'the last file stays');
    await vscode.commands.executeCommand('transcribe.previousInQueue');
    await until('the file before', () => api.session.typingUri?.path.endsWith('balls/ball.js') === true);

    // Again: what is there now is kept, and the queue's files start ticked.
    await vscode.commands.executeCommand('transcribe.transcribeFolder', folder);
    shown = api.panel.shown;
    assert.ok(shown?.mode === 'folder');
    assert.deepEqual(shown.entries.map((e) => e.typed), ['started', 'done', 'none', 'done']);
    api.session.handle({ type: 'cancelFolder' });
    assert.equal(api.panel.shown?.mode, 'sample');

    await vscode.commands.executeCommand('transcribe.endQueue');
    assert.equal(api.session.queued, null);
    shown = api.panel.shown;
    assert.ok(shown?.mode === 'sample' && shown.queue === null);
  });

  test('a sample folder put among the typed files moves to the samples', async () => {
    const stray = workspaceUri('transcriptions', 'p5js', 'stray');
    const encode = (text: string): Uint8Array => new TextEncoder().encode(text);
    await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(stray, 'sketch.js'), encode('function setup() {}\n'));
    await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(stray, 'index.html'), encode('<script src="sketch.js"></script>\n'));

    // Picked where it is, it is refused, and the sidebar stays as it was.
    const before = api.panel.shown?.mode;
    await vscode.commands.executeCommand('transcribe.transcribeFolder', stray);
    assert.equal(api.panel.shown?.mode, before);

    // What the warning's Move button does.
    const home = await api.session.moveToSamples(stray);
    assert.ok(home && home.path.endsWith('samples/p5js/stray'));
    const moved = await vscode.workspace.fs.readDirectory(home);
    assert.deepEqual(moved.map(([name]) => name).sort(), ['index.html', 'sketch.js']);
    await assert.rejects(Promise.resolve(vscode.workspace.fs.stat(stray)), 'gone from the typed files');

    await vscode.commands.executeCommand('transcribe.transcribeFolder', home);
    const shown = api.panel.shown;
    assert.ok(shown?.mode === 'folder');
    assert.deepEqual(shown.entries.map((e) => [e.path, e.ticked]), [['index.html', false], ['sketch.js', true]]);
    api.session.handle({ type: 'cancelFolder' });

    assert.equal(await api.session.moveToSamples(home), null, 'a sample is not moved again');
  });
});
