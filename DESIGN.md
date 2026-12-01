# Design

Transcribe is a port of the Transcribe panel in `luaturtleweb` (`public/transcribe.js` and `public/transcribe-panel.js`) to VS Code, for several languages.
The check works as it does there; what changes is the languages and the shell around it.

## Functional core, imperative shell

Everything that decides lives in `src/core/`, as pure functions over values, tested by plain equality under Node.
The test build bundles `vscode` in rather than leaving it external, so a core module that reaches for it fails to build.

| Module | Decides |
| --- | --- |
| `core/tokens.ts` | What a token is, and `Syntax`: what the check needs of a language, which is its lexer, whether it reads line breaks, and how its comments open. |
| `core/lex/*.ts` | One lexer per language. Each never fails and loses nothing but spacing. Python's is hand-written and makes layout tokens: `newline`, `indent`, `dedent`, and `badindent` for a dedent that lines up with nothing. The others are rules for `lex/scan.ts`'s scanner, and Go's then puts in the semicolons Go does, as `newline` tokens. |
| `core/languages.ts` | The languages: their extensions, words for colouring, and how each runs, as a `RunPlan` (data the shell carries out). Also whether a JavaScript file is a p5.js sketch. |
| `core/check.ts` | `checkTranscription(syntax, sample, typed, cursor?)`: the state, the tokens matched, the next thing to type in the sample, and the first mistake as offsets and a message. Text after the cursor counts while it agrees with the sample; where it stops agreeing with only space and comments between, it is not written yet, not a mistake. |
| `core/highlight.ts` | The sample split into coloured pieces, from its tokens and its language's words. |
| `core/view.ts` | Everything shown for a check, as lines and columns: each sample line's state, the typed lines that are right, the mistake's range and the status messages. The shell never handles an offset. |
| `core/samples.ts` | The list of samples by folder, its search, each sample's description from its first comment, and where each sample is typed, and, for one picked in the typing folder, what to say and offer instead (`misplaced`). |
| `core/queue.ts` | Transcribing a folder: its files in order, which start ticked, what starting it does as data (the files to copy, those kept as a copy is already there, the queue, and the file to open first), and stepping through the queue. |
| `core/panel.ts` | The sidebar's whole state as data (`panelState`), the messages between the sidebar and the extension, and which message a change needs (`panelUpdate`): while the same sample is typed, only how it is going, so a keystroke never sends the sample again. |
| `core/sketch.ts` | p5.js sketches. `javascriptPlan` decides from a JavaScript file's folder whether it runs as a sketch or under Node. `sketchDocument` decides what the sketch's page holds, as data: the scripts in order (from its `index.html`, or helpers by name and then the sketch), the learner's copy of each as it is (a script not typed yet is left out, and named under the canvas), which major version of p5.js, and the example's styles and markup. `sketchPage` writes the page: its content security policy, each script put in the page so it cannot end its own `<script>`, and its output and errors shown under the canvas by each file's own line numbers. |
| `core/typingAids.ts` | The settings that turning autocomplete on sets for each typing twin, and that turning it off takes out. |
| `core/typeScriptPlugin.ts` | Hover documentation in a JavaScript or TypeScript file being typed. `pluginConfig` says which file that is, for the TypeScript server plugin. `AIDS_OFF` is every language service method that is a typing aid, with what it answers when it has nothing to offer, and `withoutAids` wraps a language service so that, for a file being typed, each aid answers so, and the hover and everything else is the service's own. |

The shell is everything else, and decides nothing about the check:

| Module | Does |
| --- | --- |
| `session.ts` | Holds which sample is being typed and into which file, and the queue; reads, lists and copies files; listens for edits and file changes; and passes the core's answers to the parts below. |
| `marks.ts` | Applies the check to the editor: ticks and a cross in the glyph margin, and the mistake as a diagnostic. |
| `panelView.ts` | Hosts the sidebar's webview and passes states in and requests out. |
| `webview/panel.ts` | The sidebar's page: draws each state, posts back clicks. It keeps only the search text and, until the learner starts a folder, the boxes ticked. |
| `run.ts` | Carries out a `RunPlan`: a terminal that runs the program directly, so nothing needs quoting, or the sketch panel. A JavaScript file's plan is decided first: `session.ts` reads the sample's folder (its `index.html`, its scripts and the learner's copies of them) for `javascriptPlan`. |
| `sketchView.ts` | The panel a sketch is drawn in, with p5.js 2 and 1 from the extension's own `dist/`, and the sample's folder as the page's base. |
| `typingAids.ts` | Writes `core/typingAids.ts`'s settings into the user's settings, for each typing twin, whenever `transcribe.autocomplete` changes. |
| `typeScriptServer.ts` | Sends `core/typeScriptPlugin.ts`'s config to the plugin, through VS Code's TypeScript extension's `configurePlugin`, before the session gives a file its typing language; it wakes that extension only for a JavaScript or TypeScript file. |
| `typeScriptPlugin.ts` | The TypeScript server plugin, run inside VS Code's TypeScript server, not the extension: it keeps the config sent to it, and gives the server `withoutAids`'s language service. Built on its own into `typescript-plugin/index.js`; `package.json` depends on that folder, so npm links it into `node_modules`, where the server finds plugins, and `vsce` packs it. |
| `extension.ts` | Wiring and commands. |

## Adding a language

A language is one entry in `core/languages.ts` and a lexer in `core/lex/`.
`package.json` then needs its typing twin: a `<id>-transcription` language, a grammar in `syntaxes/` that includes the language's own, a configuration in `languages/`, and the twin's id in the shared typing-aids defaults.
`languages.test.ts` fails until all of that is there, and `samples-check.test.ts` until there are four samples in `../samples`.

## How it differs from the Lua version

- **Layout counts, where the language reads it.** Lua ignores line breaks and indentation, but Python reads both, and Go reads line breaks, so their lexers make layout tokens and the check compares them by kind.
  Indentation is compared by level, not width.
  The sample always ends with the end of its last line, which the typed program need not type.
- **One indentation mistake, said plainly.** A dedent to a column no line above sits at is one `badindent` token, not dedents followed by an error, so the learner reads "does not line up" rather than a less direct message.
- **Half-typed text is still the sample's.** Typed text may read as other tokens than it will once finished: Rust's `'a` (a lifetime) on the way to `'a'`, `1.` on the way to `1..n`, Lua's `-` on the way to a `--` comment.
  When the rest of the typed text is the sample's own text from there, or may be the start of a comment, it is still being typed, not a mistake.
- **A file, not the editor's buffer.** Each sample is typed into a real file under the typing folder, so the work survives, can be run, and is picked up again when the sample is chosen again.
- **A language of its own for the file being typed.** Each language has a typing twin, such as `rust-transcription`, that uses its grammar, but with its own language settings, so the editor's typing aids can be off for it alone.
  Without that, VS Code would type a closing bracket ahead of the learner, which the check would rightly call a mistake.
  The session gives the file this language while it is being typed, and hands it back after.
- **Documentation on hover from VS Code's own TypeScript, and nothing else of it.** `package.json` gives the JavaScript and TypeScript twins to VS Code's TypeScript server (`typescriptServerPlugins`), as Vue and Svelte give it theirs, so it reads the file being typed at its own path, and its hover is what it would be in any other file: three.js's docs from `@types/three`, with no docs of Transcribe's own.
  The server would bring every aid the twins keep out, so its plugin turns them off for that file alone.
  A hidden copy of the file, in a JavaScript or TypeScript document of its own, was tried first, and failed: VS Code keeps such a copy open as unsaved, and a TypeScript copy finds no package's types.
  A config sent before the server loads the plugin reaches it in `create`'s `info.config`, not `onConfigurationChanged`, so the plugin reads both.
- **Marks stay while the sidebar is closed.** The check runs whenever a sample is chosen, and the status bar carries its summary.

## Tests

- `src/core/**/*.test.ts` cover the core.
  `lex/python.test.ts` checks Python's lexer against Python's own `tokenize` on several standard library modules and the samples.
  `lex/references.test.ts` checks the JavaScript lexer against TypeScript's scanner, on this extension's own source, TypeScript's library files and the samples; and Go's against `go/scanner`, semicolons included, on parts of Go's standard library, when Go is installed.
  `lex/lexers.test.ts` covers each lexer's corners.
- `samples-check.test.ts` checks that every sample in `../samples`, retyped with no comments and its own spacing (in Python, half-width indentation; where layout does not count, a token a line), checks as done, and that typing each sample a character at a time never reports a mistake.
- `languages.test.ts` covers the registry, the check's behaviour in each kind of language, colouring and descriptions; that `package.json` declares every language's typing twin; and that autocomplete, off, is exactly the defaults.
- `queue.test.ts` covers a folder's order, what starting it copies, keeps and queues, stepping through the queue, and the sidebar's states for them.
- `sketch.test.ts` covers which scripts a sketch runs and in what order, with and without an `index.html`, which p5.js it gets, and the page, error lines included.
- `view.test.ts` also guards the speed of a keystroke on a 6,300 line sample, since every keystroke checks the whole file.
  Line and column lookups go through `lineIndex`, which finds the line starts once; counting them again for every token made such a file take seconds.
- `typeScriptPlugin.test.ts` covers which file is being typed, how paths compare, that the wrapped service turns off the aids for that file alone and passes the hover through, that every aid named is a method of TypeScript's own language service, and that `package.json` declares and packs the plugin.
- `test/e2e/` runs the extension in a real VS Code against a copy of `test/fixture`, typing through the editor's `type` command, in Python, Rust and p5.js sketches of one file and of several, and switches files and autocomplete, and transcribes a folder and steps through its queue.
  It hovers on a name in a TypeScript file being typed, with a stand-in for three.js in the fixture's `node_modules`, for its docs, checks that TypeScript gives the file no squiggles, suggestions or signature help, and that its squiggle comes back once the file is handed back.
