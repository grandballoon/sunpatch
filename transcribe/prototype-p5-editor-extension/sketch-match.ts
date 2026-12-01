/* PROTOTYPE. How a sketch in the p5.js web editor compares with the sketch it
 * copies, file by file. Pure: files in, statuses out.
 *
 * Both sketches come as the editor keeps them, a flat list of files and
 * folders where a folder lists its children's ids and one folder is "root".
 * Files are matched by path. What "matches" means depends on the file:
 *
 *  - a program, as `sketch.js` or `particle.js`, is typed, and checked token by
 *    token as transcribe checks any program (a minified library is not typed,
 *    so it counts as text);
 *  - any other text, as `index.html` or `style.css`, is checked line by line,
 *    ignoring the spaces at the ends of lines and blank lines at the end;
 *  - an uploaded file, as an image, has no text to compare: it matches when a
 *    file is at its path.
 *
 * A file the copy has that the sketch does not is extra, and the copy is only
 * done when it has no extra files: the correspondence is one to one. Paths
 * are matched exactly, capitals included, as the sketch's index.html loads
 * them; a file whose path differs only in its capitals is to be renamed.
 *
 * A program the copy does not have yet is still shown line by line, every
 * line to type, so there is something to copy from before the file exists. */

import { languageOf } from '../src/core/languages';
import { transcriptionView, type TranscriptionView } from '../src/core/view';

/** A file or folder as the editor's project JSON and its Redux store hold it. */
export interface RawFile {
  id: string;
  name: string;
  fileType: string;
  children: string[];
  content: string;
  url: string | null;
}

export interface SketchFile {
  id: string;
  path: string;
  content: string;
  /** Where an uploaded file is kept, or null for text typed in the editor. */
  url: string | null;
}

/** Every file of a sketch, folders left out, by its path from the root, in the
 *  order the editor lists them. */
export function sketchFiles(raw: readonly RawFile[]): SketchFile[] {
  const byId = new Map(raw.map((f) => [f.id, f]));
  const root = raw.find((f) => f.fileType === 'folder' && f.name === 'root');
  if (!root) return raw.filter((f) => f.fileType !== 'folder').map((f) => ({ id: f.id, path: f.name, content: f.content, url: f.url }));
  const out: SketchFile[] = [];
  const walk = (folder: RawFile, prefix: string) => {
    for (const id of folder.children) {
      const f = byId.get(id);
      if (!f) continue;
      if (f.fileType === 'folder') walk(f, `${prefix}${f.name}/`);
      else out.push({ id: f.id, path: prefix + f.name, content: f.content, url: f.url });
    }
  };
  walk(root, '');
  return out;
}

export type FileKind = 'program' | 'text' | 'upload';

export type FileState = 'done' | 'typing' | 'error' | 'empty' | 'missing' | 'extra';

export interface FileStatus {
  path: string;
  kind: FileKind;
  state: FileState;
  /** One line: how it is going, or what is wrong. */
  message: string;
  progress: number;
  /** For a program: the full view, to show line by line and mark in the editor. */
  view: TranscriptionView | null;
}

export interface SketchStatus {
  files: FileStatus[];
  matched: number;
  total: number;
  done: boolean;
  summary: string;
}

export function fileKind(file: SketchFile): FileKind {
  if (file.url) return 'upload';
  if (/\.min\.[a-z]+$/i.test(file.path)) return 'text';
  return languageOf(file.path) ? 'program' : 'text';
}

/** The text a line comparison reads: `\n` line breaks, no spaces at the ends
 *  of lines, no blank lines at the end. */
function textLines(text: string): string[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd());
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function shown(line: string): string {
  const t = line.trim();
  return t.length > 40 ? `\`${t.slice(0, 40)}…\`` : t === '' ? 'a blank line' : `\`${t}\``;
}

type TextCheck = Pick<FileStatus, 'state' | 'message' | 'progress'>;

/** How far `typed` has got in copying the text `want`, line by line, with the
 *  cursor at offset `cursor` in `typed`. As a program's check does, it reads
 *  what follows the cursor while it agrees with `want`; where it stops
 *  agreeing, with only space between the cursor and there, as the `</p>` an
 *  editor closes `<p>` with, or the blank line Enter leaves, it is not
 *  written yet. */
export function compareText(want: string, typed: string, cursor = typed.length): TextCheck {
  const text = typed.replace(/\r\n?/g, '\n');
  const at = typed.slice(0, cursor).replace(/\r\n?/g, '\n').length;
  const whole = compareLines(want, text);
  if (whole.check.state !== 'error' || at >= text.length) return whole.check;
  const written = compareLines(want, text.slice(0, at));
  const writing = written.check.state === 'typing' || written.check.state === 'empty';
  return writing && text.slice(at, whole.from).trim() === '' ? written.check : whole.check;
}

/** How far `typed` has got, its end being where it is typed, and the offset
 *  in it of the line with the mistake. */
function compareLines(want: string, typed: string): { check: TextCheck; from: number } {
  const w = textLines(want);
  const g = textLines(typed);
  const total = w.join('\n').length || 1;
  const done = { check: { state: 'done' as const, message: 'Matches.', progress: 1 }, from: 0 };
  if (g.length === 0) return w.length === 0 ? done : { check: { state: 'empty', message: 'Not started.', progress: 0 }, from: 0 };
  let chars = 0;
  let from = 0;
  const error = (message: string) => ({ check: { state: 'error' as const, message, progress: chars / total }, from });
  for (let i = 0; i < g.length; i++, from = typed.indexOf('\n', from) + 1) {
    const gl = g[i]!;
    const wl = w[i];
    if (wl === undefined) return error(`The file should end after line ${w.length}, but ${shown(gl)} follows.`);
    if (gl === wl) {
      chars += wl.length + 1;
      continue;
    }
    if (i === g.length - 1 && wl.startsWith(gl)) {
      return { check: { state: 'typing', message: `Typing line ${i + 1} of ${w.length}.`, progress: (chars + gl.length) / total }, from };
    }
    return error(`Line ${i + 1} should be ${shown(wl)}, but is ${shown(gl)}.`);
  }
  if (g.length < w.length) return { check: { state: 'typing', message: `${g.length} of ${w.length} lines.`, progress: chars / total }, from };
  return done;
}

/** `want` compared with `got`, the copy's file at its path, with the cursor
 *  at offset `cursor` in it, or at its end when it is not being typed in;
 *  `misnamed` is the copy's file at the same path but for capitals, when it
 *  has no file at it. */
function compareFile(want: SketchFile, got: SketchFile | undefined, misnamed: SketchFile | undefined, cursor?: number): FileStatus {
  const kind = fileKind(want);
  const base = { path: want.path, kind, view: null };
  if (!got) {
    const view = kind === 'program' ? transcriptionView(languageOf(want.path)!, want.content, '') : null;
    const message = misnamed
      ? `Rename ${misnamed.path} to ${want.path}: the capitals differ.`
      : kind === 'upload'
        ? `Upload it as ${want.path}.`
        : kind === 'program'
          ? `Add it as ${want.path}, then type it.`
          : `Add it as ${want.path}.`;
    return { ...base, state: 'missing', message, progress: 0, view };
  }
  if (kind === 'upload') return { ...base, state: 'done', message: 'Uploaded.', progress: 1 };
  if (kind === 'text') return { ...base, ...compareText(want.content, got.content, cursor) };
  const view = transcriptionView(languageOf(want.path)!, want.content, got.content, cursor);
  const state: FileState = view.state === 'done' ? 'done' : view.state === 'error' ? 'error' : view.state === 'empty' ? 'empty' : 'typing';
  // A file that matches is one of several: only the whole sketch is ready to run.
  const message = state === 'done' ? 'Matches.' : view.message;
  return { ...base, state, message, progress: view.progress, view };
}

/** Where the cursor is: in the file at `path`, at `offset` in its text. */
export interface Cursor {
  path: string;
  offset: number;
}

/** How the sketch `copy` compares with the sketch `target` it copies, with
 *  the cursor, if it is in one of its files, at `cursor`. */
export function compareSketch(target: readonly SketchFile[], copy: readonly SketchFile[], cursor: Cursor | null = null): SketchStatus {
  const copied = new Map(copy.map((f) => [f.path, f]));
  const wanted = new Set(target.map((f) => f.path));
  const extras = copy.filter((f) => !wanted.has(f.path));
  // Each extra file is the misnamed copy of at most one missing file.
  const misnamed = new Map<string, SketchFile>();
  for (const f of target) {
    if (copied.has(f.path)) continue;
    const near = extras.find((e) => e.path.toLowerCase() === f.path.toLowerCase() && ![...misnamed.values()].includes(e));
    if (near) misnamed.set(f.path, near);
  }
  const renamed = new Map([...misnamed].map(([path, f]) => [f.path, path]));
  const files = [
    ...target.map((f) => compareFile(f, copied.get(f.path), misnamed.get(f.path), cursor?.path === f.path ? cursor.offset : undefined)),
    ...extras.map(
      (f): FileStatus => ({
        path: f.path,
        kind: fileKind(f),
        state: 'extra',
        message: renamed.has(f.path)
          ? `Rename it to ${renamed.get(f.path)}: the capitals differ.`
          : 'Not in the sketch you are copying: rename or delete it.',
        progress: 0,
        view: null,
      }),
    ),
  ];
  const matched = files.filter((f) => f.state === 'done').length;
  const extra = files.filter((f) => f.state === 'extra').length;
  const done = matched === target.length && extra === 0;
  const summary = done
    ? 'Every file matches. Run the sketch!'
    : `${matched} of ${target.length} files match${extra ? `, and ${extra} ${extra === 1 ? 'is' : 'are'} extra` : ''}.`;
  return { files, matched, total: target.length, done, summary };
}

/** The user and sketch id of a link to a sketch in the p5.js web editor, as
 *  https://editor.p5js.org/p5/sketches/6vk4kMm65eE, or its full, present or
 *  embed views; or null when it is not one. */
export function parseSketchLink(link: string): { user: string; id: string } | null {
  const url = editorUrl(link);
  if (!url) return null;
  const m = url.pathname.match(/^\/([^/]+)\/(?:sketches|full|present|embed)\/([^/]+)\/?$/);
  return m ? { user: decodeURIComponent(m[1]!), id: decodeURIComponent(m[2]!) } : null;
}

/** A link to a page of the p5.js web editor, typed with or without its
 *  `https://`, or null when it is not one. */
export function editorUrl(link: string): URL | null {
  const t = link.trim();
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(t) ? t : `https://${t}`);
    return url.hostname === 'editor.p5js.org' ? url : null;
  } catch {
    return null;
  }
}

/** Where the editor serves the sketch's JSON. */
export function projectUrl(link: { user: string; id: string }): string {
  return `https://editor.p5js.org/editor/${encodeURIComponent(link.user)}/projects/${encodeURIComponent(link.id)}`;
}

/** The files of a project as the editor's JSON gives them, with every field
 *  the comparison reads, whatever is missing. */
export function projectFiles(files: readonly any[]): RawFile[] {
  return files.map(
    (f): RawFile => ({
      id: String(f.id ?? f._id),
      name: String(f.name),
      fileType: String(f.fileType ?? 'file'),
      children: (f.children ?? []).map(String),
      content: String(f.content ?? ''),
      url: f.url || null,
    }),
  );
}
