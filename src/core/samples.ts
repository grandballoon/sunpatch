/* The samples to choose from, and where each one is typed. Pure: the shell
 * finds the files and reads them; this decides what the list shows and where
 * the typing goes.
 *
 * Paths here are workspace-relative and use `/`, as VS Code's relative
 * patterns do.
 */

import type { Language } from './languages';
import { isLayout } from './tokens';

export interface Sample {
  /** The sample's file, relative to the workspace. Also its id. */
  path: string;
  /** Its file name. */
  title: string;
  /** What it is about: its first comment's first line, or its docstring's. */
  detail: string;
}

export interface SampleGroup {
  /** The folder the samples are in, under the samples folder; '' for the top. */
  folder: string;
  samples: Sample[];
}

/** A comment's text without its markers, in any of the languages: `#`,
 *  `//`, C's and OCaml's block comments, `--`, `;`, doc comment markers, and
 *  a `*` that starts a line inside. */
export function commentText(comment: string): string {
  return comment
    .replace(/^(?:\/\/[/!]?|\/\*[*!]?|#+|--(?:\[=*\[)?|;+|\(\*+)/, '')
    .replace(/(?:\*+\/|\*+\)|\]=*\])$/, '')
    .split('\n')
    .map((line) => line.replace(/^\s*\*(?!\*)\s?/, '').trim())
    .join('\n')
    .trim();
}

/** A file's own description of itself: the first line of its first comment
 *  that is not a shebang or an encoding line, or of its module docstring in
 *  Python, or else its first line of code. */
export function sampleDetail(language: Language, text: string): string {
  const src = text.replace(/\r\n?/g, '\n');
  for (const t of language.tokens(src)) {
    if (isLayout(t)) continue;
    if (t.kind === 'comment') {
      if (t.text.startsWith('#!') || /^#.*coding[:=]/.test(t.text)) continue;
      const first = firstLine(commentText(t.text));
      if (first) return first;
      continue;
    }
    if (t.kind === 'string' && language.docstrings) {
      const body = /^[rRuU]?("""|'''|"|')([\s\S]*?)\1?$/.exec(t.text)?.[2] ?? '';
      return firstLine(body);
    }
    return src.slice(src.lastIndexOf('\n', t.start) + 1, lineEndAt(src, t.start)).trim();
  }
  return '';
}

function firstLine(text: string): string {
  return text.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
}

function lineEndAt(src: string, at: number): number {
  const end = src.indexOf('\n', at);
  return end < 0 ? src.length : end;
}

/** Names in natural order: `2` before `10`, case aside. */
export const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function parentOf(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash < 0 ? '' : path.slice(0, slash);
}

/** `path` relative to `folder`, or null when it is not inside it. */
export function relativeTo(folder: string, path: string): string | null {
  const base = trimSlashes(folder);
  if (base === '') return path;
  return path.startsWith(`${base}/`) ? path.slice(base.length + 1) : null;
}

function trimSlashes(path: string): string {
  return path.replace(/^\.?\/+|\/+$/g, '');
}

/** A group's folder, as `sampleGroups` names it, relative to the workspace. */
export function groupPath(samplesFolder: string, folder: string): string {
  return [trimSlashes(samplesFolder), folder].filter(Boolean).join('/');
}

/** The samples, by folder, each folder's in name order, the top folder first. */
export function sampleGroups(samples: Sample[], samplesFolder: string): SampleGroup[] {
  const byFolder = new Map<string, Sample[]>();
  for (const sample of samples) {
    const folder = parentOf(relativeTo(samplesFolder, sample.path) ?? sample.path);
    byFolder.set(folder, [...(byFolder.get(folder) ?? []), sample]);
  }
  return [...byFolder]
    .sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : collator.compare(a, b)))
    .map(([folder, list]) => ({ folder, samples: [...list].sort((a, b) => collator.compare(a.path, b.path)) }));
}

/** The groups with only the samples whose title, detail or folder has every
 *  word of `query`, and without the groups left empty. */
export function searchSamples(groups: SampleGroup[], query: string): SampleGroup[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return groups;
  return groups
    .map((group) => ({
      ...group,
      samples: group.samples.filter((s) => {
        const haystack = `${group.folder} ${s.title} ${s.detail}`.toLowerCase();
        return words.every((w) => haystack.includes(w));
      }),
    }))
    .filter((group) => group.samples.length > 0);
}

/** Where a sample is typed, relative to the workspace: under the typing
 *  folder, at the sample's own path under the samples folder, so each sample
 *  has its own file and typing it again picks up where it was left. A sample
 *  elsewhere in the workspace keeps its workspace path; one outside the
 *  workspace (`path` null) goes at the top, by its name. Null when the
 *  sample is itself in the typing folder, as it would be typed over itself. */
export function typingPath(
  sample: { path: string | null; name: string },
  folders: { samples: string; typing: string },
): string | null {
  const typing = trimSlashes(folders.typing);
  if (sample.path !== null && relativeTo(typing, sample.path) !== null) return null;
  const within = sample.path === null ? sample.name : (relativeTo(folders.samples, sample.path) ?? sample.path);
  return typing === '' ? within : `${typing}/${within}`;
}

/** What to tell the learner who picks `path`, a file or folder in the
 *  typing folder, to transcribe: it would be typed over itself. Its sample's
 *  place is the same path under the samples folder (`home`). If something is
 *  there, `path` is most likely the learner's copy of it, and the way on is
 *  to transcribe that; if not, `path` is most likely a sample put in the
 *  wrong folder, and the way on is to move it there. No way on is offered
 *  for the typing folder itself, or when the samples folder is inside it. */
export interface Misplaced {
  message: string;
  action: { kind: 'open' | 'move'; label: string; home: string } | null;
}

export function misplaced(
  path: string,
  folders: { samples: string; typing: string },
  homeExists: boolean,
): Misplaced {
  const typing = trimSlashes(folders.typing) ? `${trimSlashes(folders.typing)}/` : 'the workspace';
  const samples = trimSlashes(folders.samples);
  const name = path.split('/').pop()!;
  const within = relativeTo(folders.typing, path);
  const home = within ? groupPath(samples, within) : null;
  const usable = home !== null && home !== path && relativeTo(folders.typing, home) === null;
  if (usable && homeExists) {
    return {
      message: `${name} is your typed copy of ${home}: ${typing} is where your typing goes. Transcribe the sample instead?`,
      action: { kind: 'open', label: `Transcribe ${home}`, home },
    };
  }
  const parent = home?.split('/').slice(0, -1).join('/') ?? '';
  return {
    message:
      `${name} is in ${typing}, where your typing goes, so it would be typed over itself.` +
      (samples ? ` Samples go in ${samples}/.` : ''),
    action: usable ? { kind: 'move', label: parent ? `Move to ${parent}/` : 'Move to the workspace', home } : null,
  };
}
