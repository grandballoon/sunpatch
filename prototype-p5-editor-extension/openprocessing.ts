/* PROTOTYPE. Sketches at openprocessing.org, as its API serves them, made
 * into sketches of the p5.js web editor to copy. Pure: JSON in, a sketch out.
 *
 * The API (https://documenter.getpostman.com/view/16936458/2s9YC1Xa6X) wants
 * a token of the reader's own on every request, and allows 40 a minute.
 * A sketch takes three: its details, its code, and its uploaded files.
 *
 * An OpenProcessing sketch in p5.js mode is only its tabs: the site writes
 * the page around them, loading p5.js and the libraries chosen. The editor
 * wants that page as a file, so the sketch made here has an `index.html`
 * written as the editor writes its own, loading the same scripts. Each tab
 * is a file named by its title, as `mySketch.js`, loaded in the tabs' order.
 * Uploaded files keep their names, as the code loads them by name. */

import type { SketchFile } from './sketch-match';
import type { Sketch } from './sketchbook';

export const OPENPROCESSING_API = 'https://openprocessing.org/api';

/** Where a reader makes the token the API wants. */
export const TOKEN_PAGE = 'https://openprocessing.org/user/#edit';

/** The id of an OpenProcessing sketch a link points to, as
 *  https://openprocessing.org/sketch/1935826 or its embed view, typed with or
 *  without its `https://`; or null when it is not one. */
export function parseOpenProcessingLink(link: string): string | null {
  const t = link.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(t) ? t : `https://${t}`);
  } catch {
    return null;
  }
  if (url.hostname !== 'openprocessing.org' && url.hostname !== 'www.openprocessing.org') return null;
  const m = url.pathname.match(/^\/sketch\/(\d+)(?:\/(?:embed|fork))?\/?$/);
  if (m) return m[1]!;
  // The old form, as http://www.openprocessing.org/visuals/?visualID=2921.
  const old = url.pathname.match(/^\/visuals\/?$/) ? url.searchParams.get('visualID') : null;
  return old && /^\d+$/.test(old) ? old : null;
}

export function openProcessingUrl(id: string): string {
  return `https://openprocessing.org/sketch/${encodeURIComponent(id)}`;
}

/** The three requests a sketch takes, by what each gives. */
export function openProcessingRequests(id: string): { details: string; code: string; files: string } {
  const base = `${OPENPROCESSING_API}/sketch/${encodeURIComponent(id)}`;
  return { details: base, code: `${base}/code`, files: `${base}/files` };
}

/** What the API's answers say about a sketch, read for the fields used. */
export interface OpenProcessingJson {
  details: any;
  code: any;
  files: any;
}

/** The file a tab is kept as: its title, with `.js` unless it names its own kind. */
export function tabPath(title: string): string {
  const t = title.trim() || 'mySketch';
  return /\.[a-z]+$/i.test(t) ? t : `${t}.js`;
}

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/** The page the editor would write for a sketch loading `head` and then `body`. */
export function indexHtml(head: readonly string[], body: readonly string[]): string {
  const script = (src: string) => `    <script src="${escapeAttr(src)}"></script>\n`;
  return (
    '<!DOCTYPE html>\n<html lang="en">\n  <head>\n' +
    head.map(script).join('') +
    '    <meta charset="utf-8" />\n  </head>\n  <body>\n    <main>\n    </main>\n' +
    body.map(script).join('') +
    '  </body>\n</html>\n'
  );
}

/** The sketch the API's answers describe, as a sketch of the p5.js web editor
 *  to copy, or why it cannot be one. */
export function openProcessingSketch(id: string, json: OpenProcessingJson): Sketch | { error: string } {
  const d = json.details ?? {};
  if (d.mode !== 'p5js') {
    const mode = typeof d.mode === 'string' ? d.mode : 'unknown';
    return { error: `it is a ${mode} sketch, and only p5.js sketches can be copied into the p5.js editor` };
  }
  const tabs = (Array.isArray(json.code) ? json.code : [])
    .filter((c: any) => c && typeof c.code === 'string')
    .map((c: any, i: number) => ({ id: String(c.codeID ?? i), path: tabPath(String(c.title ?? '')), order: Number(c.orderID ?? i), code: c.code as string }))
    .sort((a: { order: number }, b: { order: number }) => a.order - b.order);
  if (tabs.length === 0) return { error: 'it has no code' };
  const libraries = (Array.isArray(d.libraries) ? d.libraries : []).map((l: any) => l?.url).filter((u: unknown): u is string => typeof u === 'string' && u !== '');
  const engine = typeof d.engineURL === 'string' && d.engineURL ? [d.engineURL] : [];
  const scripts = tabs.filter((t: { path: string }) => t.path.endsWith('.js')).map((t: { path: string }) => t.path);
  const uploads: SketchFile[] = (Array.isArray(json.files) ? json.files : [])
    .filter((f: any) => f && typeof f.name === 'string' && typeof f.url === 'string')
    .map((f: any) => ({ id: `upload:${f.name}`, path: f.name, content: '', url: f.url }));
  return {
    site: 'openprocessing',
    user: String(d.userID ?? ''),
    id,
    slug: null,
    name: String(d.title || 'Untitled'),
    updatedAt: String(d.updatedOn ?? d.createdOn ?? ''),
    files: [
      { id: 'index.html', path: 'index.html', content: indexHtml([...engine, ...libraries], scripts), url: null },
      ...tabs.map((t: { id: string; path: string; code: string }) => ({ id: t.id, path: t.path, content: t.code, url: null })),
      ...uploads,
    ],
  };
}

/** Why a request to the API failed, said for the reader. */
export function openProcessingError(status: number): string {
  if (status === 401) return 'OpenProcessing did not accept the API token';
  if (status === 403) return 'it is private, or OpenProcessing did not accept the API token';
  if (status === 404) return 'it was not found';
  if (status === 429) return 'OpenProcessing allows 40 requests a minute, and a sketch takes 3: wait a minute and try again';
  return `HTTP ${status}`;
}
