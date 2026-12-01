/* PROTOTYPE. A user's sketchbook in the p5.js web editor: every public sketch
 * they have made, as `/editor/<user>/projects` gives it, files and all, so a
 * sketch chosen from it needs no second fetch. Pure. */

import { openProcessingUrl, parseOpenProcessingLink } from './openprocessing';
import { editorUrl, parseSketchLink, projectFiles, sketchFiles, type SketchFile } from './sketch-match';

/** Where a sketch is kept: the p5.js web editor, or openprocessing.org. */
export type Site = 'editor' | 'openprocessing';

/** The site storage names, or the editor for storage from before there were two. */
export function readSite(stored: unknown): Site {
  return stored === 'openprocessing' ? 'openprocessing' : 'editor';
}

/** A link to a sketch. An OpenProcessing link names no user, as its ids are
 *  unique across the site: there `user` is ''. */
export interface SketchLink {
  site: Site;
  user: string;
  id: string;
}

/** A sketch to copy: where it is, and its files. */
export interface Sketch {
  site: Site;
  /** Its maker's username in the editor; at OpenProcessing, their user id. */
  user: string;
  id: string;
  /** The readable name a link may use in place of its id. */
  slug: string | null;
  name: string;
  updatedAt: string;
  files: SketchFile[];
}

/** A project as the editor's JSON gives it, as a sketch of `user`'s. */
export function projectSketch(user: string, project: any): Sketch {
  return {
    site: 'editor',
    user: String(project.user?.username ?? user),
    id: String(project.id ?? project._id),
    slug: project.slug ? String(project.slug) : null,
    name: String(project.name ?? 'Untitled'),
    updatedAt: String(project.updatedAt ?? ''),
    files: sketchFiles(projectFiles(project.files ?? [])),
  };
}

/** The sketches of `user`'s sketchbook, the last changed first. */
export function sketchbook(user: string, json: any): Sketch[] {
  const projects: any[] = Array.isArray(json) ? json : (json?.projects ?? []);
  return projects.map((p) => projectSketch(user, p)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** The sketches whose names have every word of `query`, in any case. */
export function filterSketches(sketches: readonly Sketch[], query: string): Sketch[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return sketches.filter((s) => words.every((w) => s.name.toLowerCase().includes(w)));
}

/** The user named by what was typed: a username, or a link to their
 *  sketchbook or to one of their sketches. */
export function parseUser(text: string): string | null {
  const t = text.trim().replace(/^@/, '');
  if (/^[\w.-]+$/.test(t)) return t;
  const url = editorUrl(t);
  const m = url?.pathname.match(/^\/([^/]+)(?:\/(?:sketches|collections|full|present|embed)(?:\/.*)?)?\/?$/);
  return m ? decodeURIComponent(m[1]!) : null;
}

export function sketchbookUrl(user: string): string {
  return `https://editor.p5js.org/editor/${encodeURIComponent(user)}/projects`;
}

/** The sketch a link points to, at the editor or at OpenProcessing, or null
 *  when it points to neither. */
export function parseLink(text: string): SketchLink | null {
  const editor = parseSketchLink(text);
  if (editor) return { site: 'editor', ...editor };
  const id = parseOpenProcessingLink(text);
  return id ? { site: 'openprocessing', user: '', id } : null;
}

/** Where a sketch can be seen. */
export function linkUrl(link: SketchLink): string {
  return link.site === 'openprocessing'
    ? openProcessingUrl(link.id)
    : `https://editor.p5js.org/${encodeURIComponent(link.user)}/sketches/${encodeURIComponent(link.id)}`;
}

/** Whether a link points to `sketch`: at the editor by its user and its id or
 *  slug, at OpenProcessing by its id alone. */
export function isSketch(link: SketchLink, sketch: { site: Site; user: string; id: string; slug: string | null }): boolean {
  if (link.site !== sketch.site) return false;
  if (link.site === 'openprocessing') return link.id === sketch.id;
  return link.user === sketch.user && (link.id === sketch.id || link.id === sketch.slug);
}

/** Whether two sketches, or pins of them, are the same sketch. */
export function sameSketch(a: { site: Site; user: string; id: string }, b: { site: Site; user: string; id: string }): boolean {
  return a.site === b.site && a.id === b.id && (a.site === 'openprocessing' || a.user === b.user);
}

/** Who made a sketch, said for the reader. */
export function byline(sketch: { site: Site; user: string }): string {
  return sketch.site === 'openprocessing' ? 'from OpenProcessing' : `by ${sketch.user}`;
}

/** Whether the tab at `tabUrl` shows `sketch` itself, which is not a copy of it. */
export function showsSketch(tabUrl: string | null, sketch: Sketch): boolean {
  const link = tabUrl ? parseLink(tabUrl) : null;
  return !!link && isSketch(link, sketch);
}

/** Where the editor opens a blank sketch. */
export const BLANK_SKETCH_URL = 'https://editor.p5js.org/';
