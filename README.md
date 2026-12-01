# Transcribe

Type a sample program in by hand, and have each mistake pointed out the moment you make it.
It gives you the feel of typing code, without the mistakes of copying it by eye.

It knows Python, JavaScript (with p5.js sketches), TypeScript, Rust, Go, Lua, Clojure and OCaml.

## Using it

Open the **Transcribe** view from its icon in the Activity Bar.
It lists every program under the workspace's `samples/` folder, by folder, with a search bar.
Choose one, and it opens an empty file to type it into, `transcriptions/<the same path>`, beside the sample shown line by line.

As you type:

- the sidebar ticks the lines typed, tints the line to type now, and says how many lines are done;
- the first mistake turns its line red and is named, as in "Expected `m` in `name`, but found `n`.";
- in the editor, the lines typed right get a tick, and the mistake gets a cross, a squiggle and an entry in the Problems view;
- the status bar says how it is going, for when the sidebar is closed.

Once the program matches, a **Run it** button runs it.
The view's title bar can open the file you type in, start over (Undo brings your typing back), and go back to the list.
**Switch Between the Sample and Your Copy** (<kbd>Ctrl</kbd>+<kbd>Cmd</kbd>+<kbd>O</kbd> on a Mac, <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>O</kbd> elsewhere) opens the sample's own file in place of your copy, and back again.
Coming back to a sample picks up where you left it, since its file is still there.
Any other program can be transcribed too: right-click it in the Explorer and choose **Transcribe This File**, or use **Transcribe another file…** under the list.

## A whole folder

To transcribe a folder, right-click it in the Explorer and choose **Transcribe This Folder**, or click **Transcribe folder…** on its heading in the list.
The sidebar lists every file in it, its subfolders' included, with a box to tick for each.

- A ticked file is one to type.
  Every program starts ticked; a file Transcribe can't check, as an `index.html`, a stylesheet or an image, can only be copied.
- **Start typing** copies every file left unticked into the typing folder as it is, so that what you type there is the whole project, and runs.
  It never writes over a file already there, which may be your own typing.
- The ticked files are a queue, and the first you have not typed yet opens.

A folder or file in the typing folder can't be transcribed, as it would be typed over itself.
If it is your typed copy of a sample, the warning offers to transcribe the sample instead.
If it is a sample put there by mistake, the warning offers to move it to the same place under `samples/`.

While you type a file in the queue, a bar above it says which it is ("2 of 5"), with **‹** and **›** to go back and on.
Clicking "2 of 5" lists the whole queue, with how far each is typed, to go to any of them.
Once a file matches its sample, **Next** opens the next one.
<kbd>Ctrl</kbd>+<kbd>Cmd</kbd>+<kbd>]</kbd> and <kbd>Ctrl</kbd>+<kbd>Cmd</kbd>+<kbd>[</kbd> (<kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>]</kbd> and <kbd>[</kbd> elsewhere) go on and back too.
**×** ends the queue; your typing stays.
Transcribing the folder again starts with the queue's files ticked.

## Languages

| Language | Files | Run with |
| --- | --- | --- |
| Python | `.py` | The Python the Python extension has chosen, or else `python3`. |
| JavaScript | `.js`, `.mjs` | `node`; or, for a p5.js sketch, a panel beside the editor. |
| TypeScript | `.ts`, `.mts` | `node`, which runs TypeScript itself from Node 22.18. |
| Rust | `.rs` | `rustc`, into a temporary folder, through `/bin/sh`. |
| Go | `.go` | `go run`. |
| Lua | `.lua` | `lua`. |
| Clojure | `.clj`, `.cljc` | `clojure -M`, the Clojure CLI. |
| OCaml | `.ml` | `ocaml`, the toplevel. |

A JavaScript file is a p5.js sketch when it defines `setup` or `draw`, or makes a `new p5`.
The extension carries p5.js 2.4 and 1.11, so a sketch needs nothing installed and no internet.
Its `print` and `console.log` output shows under the canvas, and so does an error, with the file and line it is on.
Running it again starts it over.

### Sketches of several files

A p5.js example is often a folder: an `index.html`, a `sketch.js`, a few scripts beside it (a class for each thing it draws), a `style.css`, and images.
Put the whole folder under `samples/`, and each of its scripts is a sample of its own, typed in its own file; transcribing the folder (above) queues them, and copies the rest.
Running any of them runs the sketch as far as you have typed it.
Each script runs as your copy, as it is, and a script you have not typed yet does not run at all; the note under the canvas names it.
So what runs is only what you have written, and the sketch does what the example does once every script is typed.

- **With an `index.html`,** the sketch loads what it loads, in its order, with its stylesheets and its page.
  p5.js itself comes from the extension, of the major version the page asks for (`p5@1.11.1` gets 1.11), so an example made for p5.js 1, with `preload`, still runs.
  An add-on library loads from where the page says, a CDN or the folder.
- **Without one,** the scripts that are not sketches themselves load first, by name, and then the sketch.
  A folder of several single-file sketches still runs each on its own.

Images, sounds and data load from the sample's folder, so `loadImage('cat.png')` finds the sample's `cat.png`.

## What counts as the same program

- **Tokens, not text.** Both programs are split into the language's tokens, and compared token by token, and within a token character by character.
  Spacing counts only where the language reads it: inside a string, and between two words (`returnx` is not `return x`).
- **Lines and indentation, where the language reads them.** In Python and Go, a line break counts where it ends a statement, but not inside brackets.
  In Python, indentation counts by its levels, not its width, so two spaces copy four.
  In the other languages, line breaks and indentation are yours to choose; so are Clojure's commas.
  Blank lines never count.
- **Comments are optional.** You can type them, skip them, or add your own.
  Python's docstrings are strings, so they count.
- **A prefix while typing.** The last token, if nothing follows it, may be half typed (`pri` of `print`, `"hel` of `"hello"`), and a line not yet started does not count until there is code on it.
- **The first mistake only.** What follows it is not checked until it is fixed, as in a typing tutor.

The file you type in is coloured as its language, but with the editor's typing aids off: no closing brackets or quotes typed for you, no suggestions, no inline completions.
They live in the language settings of its typing twin, such as `[rust-transcription]`, which you can change.
Pressing Enter still indents, after a colon in Python and after an opening bracket in the brace languages.

**Turn Autocomplete On or Off**, in the view's `…` menu or the Command Palette, flips the `transcribe.autocomplete` setting.
On, you get suggestions and inline completions (such as Copilot's) as you type.
Suggestions are words from your open files, not a language server's, so open the sample beside it to have its words.
Brackets and quotes are still never closed for you, since the check would read them as typed.
While it is on, Transcribe keeps the suggestion settings for the typing twins in your user settings, and takes them out again when it is off.

## Documentation on hover

In JavaScript and TypeScript, rest the mouse on a name in the file you type in, as `Mesh` or `PerspectiveCamera`, and its documentation shows, as it would in any other file.
It is VS Code's own hover, from its TypeScript support, which reads the file at its own path, with your workspace's `node_modules`, and its `tsconfig.json` if that takes in the typing folder.
So a library's names have docs once its types are installed, as three.js's with `npm install --save-dev @types/three`.
They come from an import, as `import * as THREE from 'three'`: three.js's types do not declare a global `THREE`, as a `<script>` tag would give.

Nothing else of TypeScript's reaches the file you type in: no squiggles, suggestions, signature help, fixes, formatting or colouring of its own.
A small TypeScript server plugin that ships with Transcribe turns those off, for that file alone, and only while it is being typed.
Once you choose another sample, the file is an ordinary one again, squiggles and all.

## Settings

| Setting | Default | What it is |
| --- | --- | --- |
| `transcribe.samplesFolder` | `samples` | The folder whose programs are listed as samples. |
| `transcribe.typingFolder` | `transcriptions` | The folder where each sample is typed. |
| `transcribe.autocomplete` | off | Suggestions and inline completions in the file you type in. |

The folders are relative to the first workspace folder.

## Developing

```bash
npm install
```

```bash
npm test
```

```bash
npm run test:e2e
```

```bash
npm run package && code --install-extension transcribe.vsix
```

`npm test` runs the pure core's suite under Node.
It checks the lexers against the languages' own where it can: Python's `tokenize` (it needs `python3` 3.12 or later), TypeScript's scanner for JavaScript and TypeScript, and Go's `go/scanner` when Go is installed.
`npm run test:e2e` runs the extension in a real VS Code, typing into it as a learner would.
Every build also builds the TypeScript server plugin into `typescript-plugin/index.js`, which `npm install` links into `node_modules`, where VS Code's TypeScript server looks for it.
**Run Transcribe** in the Run view starts an Extension Development Host on the PyPractice folder.
See `DESIGN.md` for how it is put together.
