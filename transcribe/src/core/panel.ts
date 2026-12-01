/* What the sidebar shows, as data, and the messages between it and the
 * extension. Pure. The extension works out a PanelState and posts it; the
 * sidebar's page (webview/panel.ts) only draws it and posts back what the
 * learner clicks.
 */

import type { CheckState } from './check';
import { queuePlace, type FolderEntry, type Queue, type QueuePlace } from './queue';
import { sampleGroups, type Sample, type SampleGroup } from './samples';
import type { LineState, SampleLine, TranscriptionView } from './view';

/** The sample being typed, as the sidebar shows it. */
export interface SampleBody {
  kind: 'ready';
  lines: SampleLine[];
  state: CheckState;
  message: string;
  progress: number;
  currentLine: number | null;
}

export type PanelState =
  | {
      mode: 'picker';
      groups: SampleGroup[];
      /** The samples folder, as the setting names it. */
      samplesFolder: string;
      /** The sample being typed, if any, to mark in the list and go back to. */
      current: { path: string; title: string } | null;
      /** Why there is nothing to list, when there is not. */
      empty: 'no-workspace' | 'no-samples' | null;
    }
  | {
      /** The files of a folder, to tick the ones to type. */
      mode: 'folder';
      /** The folder, relative to the workspace. */
      folder: string;
      /** Where the copies go, as the setting names it. */
      typingFolder: string;
      entries: (FolderEntry & { ticked: boolean })[];
      /** Whether there is a sample to go back to. */
      hasSample: boolean;
    }
  | {
      mode: 'sample';
      title: string;
      /** Where the sample is, for the crumb above its title. */
      folder: string;
      /** The file it is typed into, relative to the workspace. */
      typingPath: string;
      /** Where the sample is in the queue being typed, if it is in one. */
      queue: QueuePlace | null;
      body: SampleBody | { kind: 'failed'; message: string };
    };

/** What the sidebar's page asks of the extension. */
export type PanelRequest =
  | { type: 'ready' }
  | { type: 'choose'; path: string }
  | { type: 'chooseFile' }
  | { type: 'showSample' }
  | { type: 'showPicker' }
  | { type: 'run' }
  | { type: 'openSettings' }
  /** Lists the files of a folder, relative to the workspace, to tick. */
  | { type: 'setupFolder'; path: string }
  /** Copies the folder's unticked files and queues the ticked ones, given
   *  relative to the folder. */
  | { type: 'startFolder'; ticked: string[] }
  | { type: 'cancelFolder' }
  | { type: 'queueStep'; step: -1 | 1 }
  | { type: 'queuePick' }
  | { type: 'endQueue' };

/** How the typing of a sample is going, without the sample itself. */
export interface SampleProgress {
  lineStates: LineState[];
  state: CheckState;
  message: string;
  progress: number;
  currentLine: number | null;
}

/** What the extension tells the sidebar's page: a whole state, or, while the
 *  same sample is typed, only how it is going, so a keystroke never sends
 *  the sample again. */
export type PanelUpdate = { type: 'state'; state: PanelState } | { type: 'progress'; progress: SampleProgress };

/** The update that takes the page from showing `previous` to showing `next`. */
export function panelUpdate(previous: PanelState | null, next: PanelState): PanelUpdate {
  if (
    previous?.mode !== 'sample' ||
    next.mode !== 'sample' ||
    previous.body.kind !== 'ready' ||
    next.body.kind !== 'ready' ||
    previous.title !== next.title ||
    previous.folder !== next.folder ||
    previous.typingPath !== next.typingPath ||
    JSON.stringify(previous.queue) !== JSON.stringify(next.queue) ||
    !sameText(previous.body.lines, next.body.lines)
  ) {
    return { type: 'state', state: next };
  }
  const { lines, state, message, progress, currentLine } = next.body;
  return { type: 'progress', progress: { lineStates: lines.map((l) => l.state), state, message, progress, currentLine } };
}

function sameText(a: SampleLine[], b: SampleLine[]): boolean {
  return a.length === b.length && a.every((line, i) => line.text === b[i]!.text);
}

/** What the extension knows, from which panelState works out what to show. */
export interface PanelInput {
  hasWorkspace: boolean;
  samplesFolder: string;
  samples: Sample[];
  /** The learner asked for the list while a sample is chosen. */
  showPicker: boolean;
  /** A folder whose files the learner is ticking, and which are ticked. */
  folderSetup: { folder: string; entries: FolderEntry[]; ticked: ReadonlySet<string> } | null;
  typingFolder: string;
  queue: Queue | null;
  current: null | {
    samplePath: string;
    title: string;
    folder: string;
    typingPath: string;
    /** The check, or why the sample could not be read. */
    view: TranscriptionView | { error: string };
  };
}

export function panelState(input: PanelInput): PanelState {
  const { current, folderSetup } = input;
  if (folderSetup) {
    return {
      mode: 'folder',
      folder: folderSetup.folder,
      typingFolder: input.typingFolder,
      entries: folderSetup.entries.map((e) => ({ ...e, ticked: e.program && folderSetup.ticked.has(e.path) })),
      hasSample: current !== null,
    };
  }
  if (input.showPicker || current === null) {
    return {
      mode: 'picker',
      groups: sampleGroups(input.samples, input.samplesFolder),
      samplesFolder: input.samplesFolder,
      current: current && { path: current.samplePath, title: current.title },
      empty: !input.hasWorkspace ? 'no-workspace' : input.samples.length === 0 ? 'no-samples' : null,
    };
  }
  const { view } = current;
  return {
    mode: 'sample',
    title: current.title,
    folder: current.folder,
    typingPath: current.typingPath,
    queue: queuePlace(input.queue, current.samplePath),
    body:
      'error' in view
        ? { kind: 'failed', message: view.error }
        : {
            kind: 'ready',
            lines: view.lines,
            state: view.state,
            message: view.message,
            progress: view.progress,
            currentLine: view.currentLine,
          },
  };
}
