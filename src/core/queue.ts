/* Transcribing a whole folder. Pure.
 *
 * The learner picks a folder and ticks which of its programs to type; the
 * rest of its files (the programs left unticked, and the files Transcribe
 * cannot check, as an `index.html`, a stylesheet or an image) are copied
 * into the typing folder as they are, so that what is typed there is the
 * whole project, and runs. The ticked files are a queue, typed one after
 * another, that the learner can go back and forth in.
 *
 * Copying never writes over a file already there, which may be the
 * learner's own typing.
 */

import { collator } from './samples';

/** How far the learner's copy of a file has got. */
export type Typed = 'none' | 'started' | 'done';

/** A file in the folder, as the list to tick shows it. */
export interface FolderEntry {
  /** The file's path, relative to the folder. */
  path: string;
  /** Whether Transcribe can check it, and so whether it can be typed. */
  program: boolean;
  /** Whether there is a copy of it in the typing folder yet: for a program,
   *  how far it is typed; for another file, `done` if it is there. */
  typed: Typed;
}

/** A queue of files to type, all from one folder. */
export interface Queue {
  /** The folder, relative to the workspace. */
  folder: string;
  /** The files to type, in order, relative to the workspace. */
  files: string[];
}

/** How far a program's copy has got, from its check's state. */
export function typedState(exists: boolean, state: 'empty' | 'typing' | 'error' | 'done'): Typed {
  if (!exists || state === 'empty') return 'none';
  return state === 'done' ? 'done' : 'started';
}

/** The folder's files in the order they are listed and typed: the
 *  folder's own first, then each subfolder's, each in natural name order. */
export function folderOrder(paths: readonly string[]): string[] {
  const depth = (p: string): string[] => p.split('/');
  return [...paths].sort((a, b) => {
    const [x, y] = [depth(a), depth(b)];
    for (let i = 0; i < Math.min(x.length, y.length); i++) {
      const lastX = i === x.length - 1;
      const lastY = i === y.length - 1;
      // A file comes before the subfolders beside it.
      if (lastX !== lastY) return lastX ? -1 : 1;
      const c = collator.compare(x[i]!, y[i]!);
      if (c !== 0) return c;
    }
    return x.length - y.length;
  });
}

/** Which files start ticked: those of the queue already made for this
 *  folder, if there is one, and otherwise every program. */
export function initiallyTicked(entries: readonly FolderEntry[], folder: string, queue: Queue | null): Set<string> {
  if (queue && queue.folder === folder) {
    const queued = new Set(queue.files);
    return new Set(entries.filter((e) => e.program && queued.has(join(folder, e.path))).map((e) => e.path));
  }
  return new Set(entries.filter((e) => e.program).map((e) => e.path));
}

/** What starting a folder does, as data: the files to copy, the queue to
 *  make, and the file to open first, the first not yet typed. `ticked` are
 *  paths relative to the folder; what is returned is relative to the
 *  workspace, but for `kept`, the files not copied as a copy is already
 *  there. */
export interface FolderStart {
  copy: string[];
  kept: string[];
  queue: Queue | null;
  first: string | null;
}

export function startFolder(folder: string, entries: readonly FolderEntry[], ticked: ReadonlySet<string>): FolderStart {
  const typed = entries.filter((e) => e.program && ticked.has(e.path));
  const copied = entries.filter((e) => !typed.includes(e));
  const files = typed.map((e) => join(folder, e.path));
  const first = typed.find((e) => e.typed !== 'done') ?? typed[0];
  return {
    copy: copied.filter((e) => e.typed === 'none').map((e) => join(folder, e.path)),
    kept: copied.filter((e) => e.typed !== 'none').map((e) => e.path),
    queue: files.length > 0 ? { folder, files } : null,
    first: first ? join(folder, first.path) : null,
  };
}

/** Where `path` is in the queue, as the sidebar shows it; null when it is
 *  not in it. */
export interface QueuePlace {
  /** 1 for the first. */
  position: number;
  total: number;
  /** The folder's name, relative to the workspace. */
  folder: string;
  previous: string | null;
  next: string | null;
}

export function queuePlace(queue: Queue | null, path: string): QueuePlace | null {
  const i = queue ? queue.files.indexOf(path) : -1;
  if (!queue || i < 0) return null;
  return {
    position: i + 1,
    total: queue.files.length,
    folder: queue.folder,
    previous: queue.files[i - 1] ?? null,
    next: queue.files[i + 1] ?? null,
  };
}

/** The file `step` places on from `path` in the queue (-1 back, 1 on), or
 *  null if there is none there. From a file not in the queue, on is its
 *  first file and back its last, so a step always lands somewhere. */
export function queueStep(queue: Queue | null, path: string | null, step: -1 | 1): string | null {
  if (!queue || queue.files.length === 0) return null;
  const i = path === null ? -1 : queue.files.indexOf(path);
  if (i < 0) return step === 1 ? queue.files[0]! : queue.files[queue.files.length - 1]!;
  return queue.files[i + step] ?? null;
}

/** A path inside `folder`, both relative to the workspace. */
export function join(folder: string, path: string): string {
  return folder === '' ? path : `${folder}/${path}`;
}
