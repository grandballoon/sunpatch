/* p5.js sketches. Pure: which files make a sketch, in what order they load,
 * and the page that runs them in a webview beside the editor.
 *
 * A sketch may be one file, or a folder of them: an example's `index.html`,
 * its `sketch.js` and the scripts beside it that it loads, its stylesheet
 * and its images. Each script is a sample of its own, typed in its own
 * file; running any of them runs the sketch as far as it is typed: the
 * learner's copy of each script, as it is, and none of a script not typed
 * yet, which the page names instead, so what runs is only what the learner
 * has written.
 *
 * `sketchDocument` decides what the page holds, as data; `sketchPage` writes
 * it out. Scripts are put in the page itself, rather than loaded from their
 * files, so that an error in one is reported with its file and line: a
 * script loaded from another origin reports only "Script error.".
 */

import { isSketch, node, type RunPlan } from './languages';

/** The folder a sample is in, as far as running it as a sketch needs. */
export interface SketchFolder {
  /** The folder's `index.html`, if it has one. */
  html: string | null;
  /** Its JavaScript files, the sample's own included. */
  scripts: readonly SketchScript[];
}

export interface SketchScript {
  /** The file's name, as `index.html` loads it. */
  name: string;
  /** The sample's text. */
  sample: string;
  /** The learner's copy, if they have one. */
  typed: string | null;
}

/** Whether there is anything of `script` typed to run. */
const isTyped = (script: SketchScript): script is SketchScript & { typed: string } =>
  script.typed !== null && script.typed.trim() !== '';

/** A script the page loads, in order. */
export type PageScript =
  /** A script put in the page, as the file `name`. */
  | { kind: 'code'; name: string; text: string; module: boolean }
  /** A script loaded from `src`, as the example's page gives it: an add-on
   *  library, or the example's own copy of p5.js. */
  | { kind: 'src'; src: string; module: boolean }
  /** p5.js itself, from the copy the extension carries, of the major
   *  version the example was made for. */
  | { kind: 'p5'; major: 1 | 2 };

/** What the page holds. */
export interface SketchDocument {
  /** The example's stylesheets and styles, as its page has them. */
  head: string;
  /** The example's page, its scripts taken out. */
  body: string;
  scripts: PageScript[];
  /** The folder's scripts the sketch loads that are not typed yet, and so
   *  are left out, in the order it would load them. */
  untyped: string[];
}

const ATTRIBUTE = (name: string) => new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');

function attribute(tag: string, name: string): string | null {
  const m = ATTRIBUTE(name).exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : null;
}

/** p5.js's own file, by its name, `p5.js` or `p5.min.js`. */
const isP5 = (src: string): boolean => /(?:^|\/)p5(?:\.min)?\.js$/i.test(src.replace(/[?#].*$/, ''));

/** The major version of p5.js a CDN address names, as in `p5@1.11.1`,
 *  `p5@1/` or cdnjs's `p5.js/1.9.0/`; 2, the current one, when it names
 *  none. */
function p5Major(src: string): 1 | 2 {
  const version = /\bp5(?:\.js)?[@/]v?(\d+)[./]/i.exec(src);
  return version?.[1] === '1' ? 1 : 2;
}

const isRemote = (src: string): boolean => /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(src);

/** The page `index.html` describes: its styles, its body, and its scripts
 *  in order, each of the folder's own put in the page. Null if it does not
 *  load p5.js. */
function documentFromHtml(html: string, folder: SketchFolder): SketchDocument | null {
  const page = html.replace(/<!--[\s\S]*?-->/g, '');
  const head = /<head\b[^>]*>([\s\S]*?)<\/head\s*>/i.exec(page)?.[1] ?? '';
  const body = /<body\b[^>]*>([\s\S]*?)<\/body\s*>/i.exec(page)?.[1] ?? '';
  const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  const scripts: PageScript[] = [];
  const untyped: string[] = [];
  for (const [, attributes, inline] of page.matchAll(SCRIPT)) {
    const module = attribute(attributes!, 'type')?.toLowerCase() === 'module';
    const src = attribute(attributes!, 'src');
    if (src === null) {
      if (inline!.trim()) scripts.push({ kind: 'code', name: 'index.html', text: inline!, module });
      continue;
    }
    const own = folder.scripts.find((s) => s.name === src.replace(/^\.\//, '').replace(/[?#].*$/, ''));
    if (own) {
      if (isTyped(own)) scripts.push({ kind: 'code', name: own.name, text: own.typed, module });
      else untyped.push(own.name);
    } else if (isP5(src) && isRemote(src)) scripts.push({ kind: 'p5', major: p5Major(src) });
    else scripts.push({ kind: 'src', src, module });
  }
  const loadsP5 = scripts.some((s) => s.kind === 'p5' || (s.kind === 'src' && isP5(s.src)));
  if (!loadsP5) return null;
  const styles = [...head.matchAll(/<link\b[^>]*>|<style\b[^>]*>[\s\S]*?<\/style\s*>/gi)]
    .map(([tag]) => tag)
    .filter((tag) => tag.toLowerCase().startsWith('<style') || attribute(tag, 'rel')?.toLowerCase() === 'stylesheet');
  return { head: styles.join('\n'), body: body.replace(SCRIPT, '').trim(), scripts, untyped };
}

/** The page for a folder with no `index.html`: p5.js, then the scripts that
 *  are not sketches themselves (helpers, as a class a sketch uses), by name,
 *  then the sketch: the one being run, or else the folder's only one. Null
 *  if there is no one sketch to run. */
function documentFromScripts(folder: SketchFolder, main: string): SketchDocument | null {
  const sketches = folder.scripts.filter((s) => isSketch(s.sample) || (s.name === main && isSketch(s.typed ?? '')));
  const sketch = sketches.find((s) => s.name === main) ?? (sketches.length === 1 ? sketches[0] : undefined);
  if (!sketch) return null;
  const helpers = folder.scripts
    .filter((s) => !sketches.includes(s))
    .toSorted((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const loaded = [...helpers, sketch];
  return {
    head: '',
    body: '',
    scripts: [
      { kind: 'p5', major: 2 },
      ...loaded.filter(isTyped).map((s): PageScript => ({ kind: 'code', name: s.name, text: s.typed, module: false })),
    ],
    untyped: loaded.filter((s) => !isTyped(s)).map((s) => s.name),
  };
}

/** The sketch that running `main`, in `folder`, runs; or null if it is not
 *  one, and is a program for Node. */
export function sketchDocument(folder: SketchFolder, main: string): SketchDocument | null {
  return (folder.html !== null && documentFromHtml(folder.html, folder)) || documentFromScripts(folder, main);
}

/** How to run the JavaScript file `file`, named `main` in `folder`. */
export function javascriptPlan(
  folder: SketchFolder,
  file: string,
  main: string,
): Exclude<RunPlan, { kind: 'javascript' }> {
  const document = sketchDocument(folder, main);
  return document ? { kind: 'sketch', title: main, document } : node(file);
}

export interface SketchPageInput {
  title: string;
  document: SketchDocument;
  /** Where the webview loads each major version of p5.js from. */
  p5: Record<1 | 2, string>;
  /** The sample's folder as the webview sees it, ending in `/`, so that
   *  `loadImage('cat.png')`, a stylesheet and an add-on library are found
   *  beside the sketch. */
  base: string;
  /** The webview's own source, for its content security policy. */
  cspSource: string;
  nonce: string;
}

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Text safe to put in a `<script>`: only `</script` could end it. */
const inScript = (text: string): string => text.replace(/<\/(script)/gi, '<\\/$1');

/** An attribute's value as the example's page gave it, which may already
 *  hold entities, quoted. */
const quoted = (value: string): string => `"${value.replace(/"/g, '&quot;')}"`;

/** The line the log starts with when some of the sketch's scripts are not
 *  typed yet, so that what does not run is not a surprise. */
function untypedNote(untyped: readonly string[]): string {
  if (untyped.length === 0) return '';
  return `<div class="warn">Not typed yet, so not run: ${escapeHtml(untyped.join(', '))}</div>`;
}

/** The page. It knows the lines each script is on, so that an error's line
 *  is given as its file's. */
export function sketchPage(input: SketchPageInput): string {
  const { cspSource, nonce, document } = input;
  const csp = [
    "default-src 'none'",
    // p5.js may build functions from strings (for shaders), so it needs eval;
    // an example may load an add-on library from a CDN.
    `script-src 'nonce-${nonce}' 'unsafe-eval' ${cspSource} https:`,
    `style-src 'unsafe-inline' ${cspSource} https:`,
    `img-src ${cspSource} https: data: blob:`,
    `media-src ${cspSource} https: data: blob:`,
    `font-src ${cspSource} https: data:`,
    `connect-src ${cspSource} https:`,
    'worker-src blob:',
  ].join('; ');
  let page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<base href="${escapeHtml(input.base)}">
<title>${escapeHtml(input.title)}</title>
<style>
  html, body { margin: 0; background: var(--vscode-editor-background); color: var(--vscode-editor-foreground); }
  body { display: flex; flex-direction: column; gap: 12px; padding: 16px; font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); }
  main canvas { display: block; max-width: 100%; height: auto !important; }
  #log { order: 1; margin: 0; font-family: var(--vscode-editor-font-family); font-size: var(--vscode-editor-font-size); white-space: pre-wrap; }
  #log:empty { display: none; }
  #log .error { color: var(--vscode-errorForeground); }
  #log .warn { color: var(--vscode-editorWarning-foreground); }
</style>
<script nonce="${nonce}">
(() => {
  const scripts = SCRIPT_LINES;
  const log = (kind, text) => {
    const list = document.getElementById('log');
    if (!list) return;
    const line = document.createElement('div');
    line.className = kind;
    line.textContent = text;
    list.append(line);
  };
  const show = (value) => (typeof value === 'string' ? value : (() => {
    try { return JSON.stringify(value) ?? String(value); } catch { return String(value); }
  })());
  for (const kind of ['log', 'info', 'warn', 'error']) {
    const original = console[kind].bind(console);
    console[kind] = (...values) => {
      original(...values);
      log(kind, values.map(show).join(' '));
    };
  }
  window.addEventListener('error', (event) => {
    const script = event.filename === location.href
      ? scripts.find((s) => s.first <= event.lineno && event.lineno <= s.last)
      : undefined;
    const where = script ? \` (\${script.name}, line \${event.lineno - script.first + 1})\` : '';
    log('error', \`\${event.message}\${where}\`);
  });
})();
</script>
${document.head}
</head>
<body>
${document.body}
<pre id="log" aria-live="polite">${untypedNote(document.untyped)}</pre>
`;
  const lines: { name: string; first: number; last: number }[] = [];
  for (const script of document.scripts) {
    const type = script.kind !== 'p5' && script.module ? ' type="module"' : '';
    if (script.kind === 'p5') page += `<script src="${escapeHtml(input.p5[script.major])}"></script>\n`;
    else if (script.kind === 'src') page += `<script src=${quoted(script.src)}${type}></script>\n`;
    else {
      page += `<script nonce="${nonce}"${type}>\n`;
      const first = page.split('\n').length;
      const text = inScript(script.text).replace(/\n?$/, '\n');
      page += `${text}</script>\n`;
      lines.push({ name: script.name, first, last: first + text.split('\n').length - 2 });
    }
  }
  page += '</body>\n</html>\n';
  // On one line, so putting it in moves no line.
  return page.replace('SCRIPT_LINES', () => inScript(JSON.stringify(lines)));
}
