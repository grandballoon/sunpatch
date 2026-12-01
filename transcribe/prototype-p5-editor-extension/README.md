# PROTOTYPE: Transcribe for the p5.js web editor

Throwaway code.
It is here to answer questions, not to become the real extension.

1. Can a Chrome extension reliably read the sketch, and hear every change, from the CodeMirror 6 editor at editor.p5js.org?
2. Can it draw ticks and mistake marks over that editor well enough to be worth having?
3. Can it check a whole sketch of several files against any public sketch, file for file?
4. Can it show the p5.js reference for a name when the mouse rests on it, as the editor does not?
5. Can it find a sketch to copy, and a blank sketch to copy it into, without leaving the panel?
6. Can it copy a p5.js sketch from openprocessing.org as well?

## Run it

From `transcribe/`:

```bash
node prototype-p5-editor-extension/build.mjs
```

Then in Chrome, open `chrome://extensions`, turn on Developer mode, choose **Load unpacked**, and pick `transcribe/prototype-p5-editor-extension/dist`.
After rebuilding, press the reload icon on the extension's card and reload the editor tab.

Open https://editor.p5js.org, and click the extension's toolbar icon to open the side panel.
Then either:

- open a public sketch in the tab, and click **Copy the sketch in this tab**;
- pick a sketch you pinned earlier;
- type a username, as `p5` for the editor's own examples, click **Show sketches**, and pick one;
- paste a link to a public sketch, as `https://editor.p5js.org/p5/sketches/6vk4kMm65eE` or `https://openprocessing.org/sketch/1142958`; or
- choose one of transcribe's own samples, and type it into the open file.

## Choosing a sketch to copy

**Show sketches** fetches `https://editor.p5js.org/editor/<user>/projects`, the route the editor's own sketch list uses.
It returns every public sketch of that user with all of its files, so picking one needs no second fetch.
The list is newest first, and the filter keeps the sketches whose names hold every word typed.
A username can be typed bare, with an `@`, or as any link to that user's pages, with or without `https://`.

**Copy the sketch in this tab** shows only while the tab shows a sketch.
It loads that sketch, then swaps the tab for a blank sketch at https://editor.p5js.org to copy it into, while the panel keeps the sketch it loaded.
**Open a blank sketch** does the same swap at any time.
If the tab shows the very sketch being copied, the panel says so instead of comparing it with itself, which would match every file.

**Pin this sketch** shows whenever the tab shows a sketch, even while copying another.
It keeps the sketch in the **Pinned** list to copy later, without starting to copy it.
Pinning fetches the sketch once, for its name and to be sure it is public, but keeps only where it is and what it is called.
Its files are fetched again when it is picked, so they are never out of date.
Pins are kept in `chrome.storage.local`, so they outlast the panel and the browser, and every window's panel shows the same list.
Click **Unpin this sketch**, or a pin's **×**, to drop it.

`pins.ts` is pure: it adds, finds and removes pins, and reads them back from storage, leaving out anything malformed.

## Sketches from OpenProcessing

A p5.js sketch at openprocessing.org can be copied, and pinned, as a sketch of the editor can: open it in the tab, or paste a link to it.
**Copy the sketch in this tab** then swaps the tab for a blank sketch in the editor.

OpenProcessing's API (https://documenter.getpostman.com/view/16936458/2s9YC1Xa6X) wants a token of the reader's own on every request.
The first time the panel needs one, it asks for it, with a link to the account settings where it is made.
The token is kept in `chrome.storage.local`, and sent only to `openprocessing.org/api`.
The API allows 40 requests a minute, and a sketch takes three: its details, its code, and its uploaded files.

An OpenProcessing sketch is only its tabs: the site writes the page around them.
The sketch to copy has an `index.html` written as the editor writes its own, loading the sketch's p5.js, then its libraries, then each tab, in the tabs' order.
Each tab is a file named by its title, as `mySketch.js`, so a blank sketch's `sketch.js` is to be renamed, and its `style.css`, which OpenProcessing does not have, deleted.
Uploaded files keep their names, since the code loads them by name.

`openprocessing.ts` is pure: it reads links to OpenProcessing, and makes the API's answers into a sketch.

## Switching sketches, and closing the panel

While a sketch or sample is being copied, the pins, the sketchbook, the link box and the samples fold away under **Choose another sketch**, above the comparison.
Click it to open them without stopping: the comparison stays on screen, and the pin being copied is marked **copying**.
Picking another sketch there copies it in place of the first, and folds the list away again.
Your copy itself is never touched by this: it is the sketch open in the editor tab, and picking the first sketch again compares with it as it was.
Only **Open a blank sketch** replaces it.

What is being copied is kept in `chrome.storage.local`, the sketch with all its files, so closing the panel and opening it again, even after restarting the browser, goes on with the same sketch and needs no fetch.
**Stop** forgets it.

`copying.ts` is pure: it reads back what storage says is being copied, leaving out anything malformed.

`sketchbook.ts` is pure: it turns the editor's JSON into sketches, filters them, reads usernames from what is typed, and tells whether a tab's URL shows a given sketch.

## Copying a whole sketch

The panel fetches the sketch's project JSON from `https://editor.p5js.org/editor/<user>/projects/<id>`, the route the editor itself uses, which needs no sign-in for a public sketch.
It lists every file of the sketch by its path, folders included, and compares each with the file at the same path in the sketch open in the editor:

- a program, as `sketch.js`, is checked token by token, as transcribe checks any program, with its marks drawn in the editor while it is open;
- other text, as `index.html` or `style.css`, is checked line by line, ignoring spaces at the ends of lines and blank lines at the end, and has a button to copy its text;
- an uploaded file, as an image, matches once a file is at its path, and links to the original to download and upload.

A program your sketch does not have yet still shows every line to type, so you can read it before adding the file.

The open file is checked up to the cursor, not to the end of its text.
The editor puts text ahead of the cursor before it is typed: the `)` it closes a `(` with, the `"` it closes a `"` with, the `</h1>` it closes `<h1>` with, and the `}` and indented blank line Enter leaves between braces.
What follows the cursor counts while it agrees with the sketch you are copying.
Where it stops agreeing, with nothing but space between the cursor and there, it is not written yet, and is not marked as a mistake.
A mistake before the cursor, or in code already written past it, is still marked.
The page sends the cursor with the text, and again whenever it moves, since moving it changes what is still to write.
Paths must match exactly, capitals included, as the sketch's `index.html` loads them; a file whose name differs only in its capitals is to be renamed, and the panel says so.
A file in your sketch that the other does not have is extra, and stops the sketch from matching.
Only when every file matches, and none is extra, does the panel say to run it.
Click a file in the list to see it; otherwise the panel shows the file open in the editor.

## Documentation on hover

Rest the mouse on a p5.js name in the editor, as `circle` or `mouseX`, and a pop-up shows the start of its reference, how to call it, its parameters, and a link to its page at p5js.org.
It stays open while the mouse is on the name or on the pop-up, and closes when you type or scroll.

The reference is taken at build time, by `extract-docs.mjs`, from the JSDoc in the type declarations p5.js 2.4 ships (`node_modules/p5/types/global.d.ts`).
It covers the 725 globals, cut to the first two paragraphs of each description: about 280 KB, bundled into `page.js`.
`hover-docs.ts` decides, purely, what a place in the text shows: only a global read as a name in the code, not a word in a comment or string, not a property as the `x` of `this.x`, and not a name the sketch declares itself, except `setup`, `draw` and the other functions p5.js calls.
`page-hover.ts` is its shell: it watches the mouse and draws the pop-up.
The pop-up is a child of `<body>`, so nothing in the editor's layout can clip or cover it, and takes its colors from the editor, so it matches the theme.
Leaving the name closes it only after 300 ms, so the mouse can cross to the pop-up and click its link.
**Diagnostics** says whether the last pop-up's first line could be seen, and if not, what covered it.

## How it is split

- `page.ts` runs in the editor page's own JavaScript world (`"world": "MAIN"`).
  It finds the `EditorView` from the `.cm-content` element, installs an update listener using only statics reachable from `view.constructor`, and draws the marks it is told to draw.
  A 300 ms poll backs the listener up, re-finds the editor if it was replaced, and reinstalls the listener if `setState` dropped it.
  It finds the editor's Redux store, which holds every file, through the React fiber on the editor's DOM, and sends all the files on every change.
  The store gets the open file's text only a second after typing stops, so that file's text is CodeMirror's, once CodeMirror shows it.
- `bridge.ts` runs in the extension's isolated world and only relays messages between the page and the panel.
- `sketch-match.ts` is pure: it turns the editor's flat file list into paths and compares two sketches, file by file.
- `panel.ts` is the side panel.
  It fetches the sketch to copy, runs the comparisons, shows the result, and sends back the open file's marks as plain data.
- The panel's **Diagnostics** box shows how the editor and its store were found, which route each change arrived by, whether the editor shows the open file yet, and whether marks were dropped as stale.

## Known shortcuts

- Messages from the page are trusted; any script on the page could post fake ones.
- Uploaded files are checked only by path, not by their contents.
- A minified file, as `p5.sound.min.js`, is compared as text, not typed.
- Marks are only drawn for lines CodeMirror has rendered, and are redrawn on every update and scroll.
- Only pins and what is being copied are remembered: closing the panel forgets the link typed and the sketch list.
- What is being copied is one for the whole browser, so every window's panel opens on the last one chosen.
- A private sketch cannot be pinned, as it cannot be copied: the panel fetches without the editor's sign-in.
- Only the 60 newest sketches that pass the filter are listed at once.
- Only p5.js sketches at OpenProcessing can be copied: one in HTML, Processing.js or Java mode is refused.
- OpenProcessing's response shapes are taken from its API documentation's examples, not yet seen from the live API.
- An OpenProcessing user's sketches are not listed: only a link, a pin, or the tab finds one.
- A sketch kept from OpenProcessing names its maker by their user id, so the panel says only that it is from OpenProcessing.
- Collections are not browsed: `/editor/<user>/collections` came back empty for `p5`, so a user's sketches are the only list.
- A blank sketch replaces whatever the tab showed, unsaved changes included, as navigating away in the editor would.
- The pop-ups are p5.js 2.4's reference, even for a sketch that loads p5.js 1.
- Methods, as the `add` of `v.add()`, get no pop-up, since what `v` is cannot be told from the text alone.
