/* PROTOTYPE. What the panel is copying, kept in chrome.storage so it outlasts
 * the panel: closing it and opening it again goes on with the same sketch.
 * Pure: the panel reads and writes storage and passes the values in.
 *
 * A sketch is kept whole, files and all, so reopening the panel needs no
 * fetch, and the comparison goes on with the files it started with. */

import type { SketchFile } from './sketch-match';
import { readSite, type Sketch } from './sketchbook';

export type Copying =
  /** A sketch of the p5.js web editor or of OpenProcessing; `from` says where it was found. */
  | { kind: 'sketch'; sketch: Sketch; from: string }
  /** One of transcribe's own samples, by its path. */
  | { kind: 'sample'; path: string }
  /** A sample pasted into the panel. */
  | { kind: 'paste'; text: string };

const isString = (v: unknown): v is string => typeof v === 'string';

function readFile(f: any): SketchFile | null {
  if (!f || !isString(f.id) || !isString(f.path) || !isString(f.content)) return null;
  if (f.url !== null && !isString(f.url)) return null;
  return { id: f.id, path: f.path, content: f.content, url: f.url };
}

function readSketch(s: any): Sketch | null {
  if (!s || !isString(s.user) || !isString(s.id) || !isString(s.name) || !Array.isArray(s.files)) return null;
  const files = s.files.map(readFile);
  if (files.includes(null)) return null;
  return {
    site: readSite(s.site),
    user: s.user,
    id: s.id,
    slug: isString(s.slug) ? s.slug : null,
    name: s.name,
    updatedAt: isString(s.updatedAt) ? s.updatedAt : '',
    files: files as SketchFile[],
  };
}

/** What storage says is being copied, or null when it holds nothing that is
 *  one, as storage written by an older build. */
export function readCopying(stored: unknown): Copying | null {
  const c = stored as any;
  if (!c || typeof c !== 'object') return null;
  if (c.kind === 'sample' && isString(c.path)) return { kind: 'sample', path: c.path };
  if (c.kind === 'paste' && isString(c.text)) return { kind: 'paste', text: c.text };
  if (c.kind !== 'sketch') return null;
  const sketch = readSketch(c.sketch);
  return sketch && { kind: 'sketch', sketch, from: isString(c.from) ? c.from : '' };
}
